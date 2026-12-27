package com.ecommerce.order.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.ecommerce.order.clients.PaymentGateway;
import com.ecommerce.order.clients.PaymentResult;
import com.ecommerce.order.clients.ProductCatalog;
import com.ecommerce.order.clients.ProductInfo;
import com.ecommerce.order.domain.Order;
import com.ecommerce.order.domain.OrderItem;
import com.ecommerce.order.domain.OrderRepository;
import com.ecommerce.order.domain.OrderStatus;
import com.ecommerce.order.messaging.OrderEvents;
import com.ecommerce.order.web.ApiException;
import com.ecommerce.order.web.OrderDtos.CreateOrderRequest;
import com.ecommerce.order.web.OrderDtos.OrderItemRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Placing an order, step by step:
 *
 * 1. Same Idempotency-Key as an earlier order: return that order (double click).
 * 2. Ask the Product Service for each sku's price. The client never sends a price.
 * 3. Reserve the stock, item by item. If one item is out of stock, give back what
 *    was already reserved and answer 409.
 * 4. Save the order (PENDING_PAYMENT) and charge the card.
 * 5. Paid: status PAID and an invoice. Declined: give the stock back, status PAYMENT_FAILED, 402.
 *
 * There is no transaction across services, so step 3 and 5 undo their own work
 * by hand ("compensation").
 */
@Service
public class OrderService {

    private static final Logger LOG = LoggerFactory.getLogger("order-service");
    private static final String DEFAULT_PAYMENT_METHOD = "pm_card_visa";

    private final OrderRepository orders;
    private final ProductCatalog catalog;
    private final PaymentGateway payments;
    private final OrderEvents events;
    private final InvoiceService invoices;

    public OrderService(OrderRepository orders, ProductCatalog catalog, PaymentGateway payments, OrderEvents events,
                        InvoiceService invoices) {
        this.orders = orders;
        this.catalog = catalog;
        this.payments = payments;
        this.events = events;
        this.invoices = invoices;
    }

    /** created is false when an earlier order with the same Idempotency-Key was returned. */
    public record PlaceResult(Order order, boolean created) {
    }

    private record Reservation(String productId, int quantity) {
    }

    public PlaceResult place(CreateOrderRequest request, String idempotencyKey) {
        String key = (idempotencyKey == null || idempotencyKey.isBlank()) ? null : idempotencyKey.trim();
        if (key != null) {
            Optional<Order> earlier = orders.findByIdempotencyKey(key);
            if (earlier.isPresent()) {
                return new PlaceResult(earlier.get(), false);
            }
        }

        // The same sku twice in one request counts as one line.
        Map<String, Integer> quantities = new LinkedHashMap<>();
        for (OrderItemRequest item : request.items()) {
            quantities.merge(item.sku().trim(), item.quantity(), Integer::sum);
        }

        List<ProductInfo> products = new ArrayList<>();
        for (String sku : quantities.keySet()) {
            products.add(catalog.findBySku(sku));
        }
        String currency = products.get(0).currency();
        if (products.stream().anyMatch(product -> !product.currency().equals(currency))) {
            throw ApiException.badRequest("MIXED_CURRENCY", "All items of one order must have the same currency");
        }

        List<Reservation> reserved = new ArrayList<>();
        try {
            for (ProductInfo product : products) {
                int quantity = quantities.get(product.sku());
                catalog.adjustStock(product.productId(), -quantity);
                reserved.add(new Reservation(product.productId(), quantity));
            }
        } catch (RuntimeException ex) {
            giveBack(reserved);
            throw ex;
        }

        Order order = new Order(UUID.randomUUID().toString(), request.customerId().trim(), currency, key);
        for (ProductInfo product : products) {
            order.addItem(new OrderItem(product.sku(), product.productId(), product.title(), product.price(),
                    quantities.get(product.sku())));
        }
        try {
            order = orders.saveAndFlush(order);
        } catch (DataIntegrityViolationException ex) {
            // Two requests with the same Idempotency-Key at the same moment: keep the first.
            giveBack(reserved);
            if (key != null) {
                Optional<Order> first = orders.findByIdempotencyKey(key);
                if (first.isPresent()) {
                    return new PlaceResult(first.get(), false);
                }
            }
            throw ex;
        }

        String paymentMethod = request.paymentMethod() == null || request.paymentMethod().isBlank()
                ? DEFAULT_PAYMENT_METHOD : request.paymentMethod();
        PaymentResult payment = payments.charge(order.getId(), order.getTotal(), currency, paymentMethod);

        if (payment.succeeded()) {
            order.markPaid(payment.paymentId());
            order = orders.save(order);
            LOG.info("order {} paid, total {} {}", order.getId(), order.getTotal(), currency);
            createInvoice(order);
            events.publish(OrderEvents.ORDER_PAID, order);
            return new PlaceResult(order, true);
        }

        giveBack(reserved);
        order.markPaymentFailed(payment.paymentId(), payment.failureReason());
        order = orders.save(order);
        LOG.info("order {} payment failed: {}", order.getId(), payment.failureReason());
        events.publish(OrderEvents.ORDER_PAYMENT_FAILED, order);
        throw new ApiException(HttpStatus.PAYMENT_REQUIRED, "PAYMENT_FAILED", payment.failureReason(),
                Map.of("orderId", order.getId(), "status", order.getStatus().name()));
    }

    public Order get(String id) {
        return orders.findById(id).orElseThrow(() -> ApiException.notFound("Order '" + id + "' was not found"));
    }

    public List<Order> forCustomer(String customerId) {
        return orders.findByCustomerIdOrderByCreatedAtDesc(customerId);
    }

    /** Paid orders are refunded and their stock given back. Cancelling twice is a 409. */
    public Order cancel(String id) {
        Order order = get(id);
        if (order.getStatus() == OrderStatus.CANCELLED) {
            throw ApiException.conflict("ALREADY_CANCELLED", "Order '" + id + "' is already cancelled", null);
        }
        if (order.getStatus() == OrderStatus.PAID) {
            payments.refund(order.getPaymentId());
            List<Reservation> toGiveBack = order.getItems().stream()
                    .map(item -> new Reservation(item.getProductId(), item.getQuantity()))
                    .toList();
            giveBack(toGiveBack);
        }
        // PAYMENT_FAILED already gave its stock back; PENDING_PAYMENT never kept any for long.
        order.markCancelled();
        order = orders.save(order);
        events.publish(OrderEvents.ORDER_CANCELLED, order);
        return order;
    }

    /** The customer has already paid, so a problem here must not look like a failed order. */
    private void createInvoice(Order order) {
        try {
            invoices.forOrder(order);
        } catch (RuntimeException ex) {
            LOG.error("no invoice yet for order {}, it is made when somebody asks for it: {}",
                    order.getId(), ex.getMessage());
        }
    }

    private void giveBack(List<Reservation> reserved) {
        for (Reservation reservation : reserved) {
            try {
                catalog.adjustStock(reservation.productId(), reservation.quantity());
            } catch (RuntimeException ex) {
                // Logged as an error so it shows on the Grafana error panel: stock needs fixing by hand.
                LOG.error("could not give back {} unit(s) of product {}: {}",
                        reservation.quantity(), reservation.productId(), ex.getMessage());
            }
        }
    }
}
