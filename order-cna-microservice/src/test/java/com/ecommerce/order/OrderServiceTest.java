package com.ecommerce.order;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import com.ecommerce.order.clients.PaymentGateway;
import com.ecommerce.order.clients.SimulatedPaymentGateway;
import com.ecommerce.order.domain.Order;
import com.ecommerce.order.domain.OrderRepository;
import com.ecommerce.order.domain.OrderStatus;
import com.ecommerce.order.messaging.OrderEvents;
import com.ecommerce.order.service.InvoiceService;
import com.ecommerce.order.service.OrderService;
import com.ecommerce.order.service.OrderService.PlaceResult;
import com.ecommerce.order.web.ApiException;
import com.ecommerce.order.web.OrderDtos.CreateOrderRequest;
import com.ecommerce.order.web.OrderDtos.OrderItemRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The order flow without Spring: a fake Product Service, the simulated payment, a mocked database. */
class OrderServiceTest {

    private FakeCatalog catalog;
    private PaymentGateway payments;
    private OrderRepository orders;
    private OrderEvents events;
    private InvoiceService invoices;
    private OrderService service;

    @BeforeEach
    void setUp() {
        catalog = new FakeCatalog()
                .add("301671", "sku2441", "Evening Platform Pumps", "145.99", 5)
                .add("301672", "sku3101", "Memory Foam House Slippers", "29.50", 0);
        payments = spy(new SimulatedPaymentGateway());
        orders = mock(OrderRepository.class);
        when(orders.save(any(Order.class))).thenAnswer(call -> call.getArgument(0));
        when(orders.saveAndFlush(any(Order.class))).thenAnswer(call -> call.getArgument(0));
        when(orders.findByIdempotencyKey(anyString())).thenReturn(Optional.empty());
        events = mock(OrderEvents.class);
        invoices = mock(InvoiceService.class);
        service = new OrderService(orders, catalog, payments, events, invoices);
    }

    private static CreateOrderRequest request(String paymentMethod, OrderItemRequest... items) {
        return new CreateOrderRequest("ada@example.com", List.of(items), paymentMethod);
    }

    @Test
    void aPaidOrderTakesThePriceFromTheProductServiceAndReservesStock() {
        PlaceResult result = service.place(request(null, new OrderItemRequest("sku2441", 2)), null);

        Order order = result.order();
        assertThat(result.created()).isTrue();
        assertThat(order.getStatus()).isEqualTo(OrderStatus.PAID);
        assertThat(order.getTotal()).isEqualByComparingTo("291.98");
        assertThat(order.getItems()).hasSize(1);
        assertThat(order.getItems().get(0).getUnitPrice()).isEqualByComparingTo("145.99");
        assertThat(catalog.stockOf("301671")).isEqualTo(3);
        verify(payments).charge(anyString(), eq(new BigDecimal("291.98")), eq("USD"), eq("pm_card_visa"));
        verify(invoices).forOrder(order);
        verify(events).publish(OrderEvents.ORDER_PAID, order);
    }

    @Test
    void aProblemWithTheInvoiceDoesNotFailAPaidOrder() {
        when(invoices.forOrder(any(Order.class))).thenThrow(new IllegalStateException("database is gone"));

        Order order = service.place(request(null, new OrderItemRequest("sku2441", 1)), null).order();

        assertThat(order.getStatus()).isEqualTo(OrderStatus.PAID);
        verify(events).publish(OrderEvents.ORDER_PAID, order);
    }

    @Test
    void theSameSkuTwiceBecomesOneLine() {
        PlaceResult result = service.place(
                request(null, new OrderItemRequest("sku2441", 1), new OrderItemRequest("sku2441", 2)), null);

        assertThat(result.order().getItems()).hasSize(1);
        assertThat(result.order().getItems().get(0).getQuantity()).isEqualTo(3);
        assertThat(catalog.stockOf("301671")).isEqualTo(2);
    }

    @Test
    void anItemOutOfStockGivesBackWhatWasAlreadyReserved() {
        assertThatThrownBy(() -> service.place(
                request(null, new OrderItemRequest("sku2441", 2), new OrderItemRequest("sku3101", 1)), null))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "OUT_OF_STOCK");

        // The 2 pumps reserved first went back.
        assertThat(catalog.stockOf("301671")).isEqualTo(5);
        verify(orders, never()).saveAndFlush(any(Order.class));
        verify(payments, never()).charge(anyString(), any(), anyString(), anyString());
    }

    @Test
    void aDeclinedCardGivesTheStockBackAndKeepsTheFailedOrder() {
        assertThatThrownBy(() -> service.place(
                request("pm_card_chargeDeclined", new OrderItemRequest("sku2441", 2)), null))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "PAYMENT_FAILED");

        assertThat(catalog.stockOf("301671")).isEqualTo(5);
        ArgumentCaptor<Order> saved = ArgumentCaptor.forClass(Order.class);
        verify(orders).save(saved.capture());
        assertThat(saved.getValue().getStatus()).isEqualTo(OrderStatus.PAYMENT_FAILED);
        assertThat(saved.getValue().getFailureReason()).contains("declined");
        verify(invoices, never()).forOrder(any(Order.class));
        verify(events).publish(OrderEvents.ORDER_PAYMENT_FAILED, saved.getValue());
    }

    @Test
    void theSameIdempotencyKeyReturnsTheFirstOrder() {
        Order first = service.place(request(null, new OrderItemRequest("sku2441", 1)), "checkout-1").order();
        when(orders.findByIdempotencyKey("checkout-1")).thenReturn(Optional.of(first));
        int callsBefore = catalog.stockCalls;

        PlaceResult again = service.place(request(null, new OrderItemRequest("sku2441", 1)), "checkout-1");

        assertThat(again.created()).isFalse();
        assertThat(again.order().getId()).isEqualTo(first.getId());
        // No second reservation: the double click did not take stock twice.
        assertThat(catalog.stockCalls).isEqualTo(callsBefore);
        assertThat(catalog.stockOf("301671")).isEqualTo(4);
    }

    @Test
    void anUnknownSkuIsABadRequestAndReservesNothing() {
        assertThatThrownBy(() -> service.place(request(null, new OrderItemRequest("no-such-sku", 1)), null))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "UNKNOWN_SKU");
        assertThat(catalog.stockCalls).isZero();
    }

    @Test
    void cancellingAPaidOrderRefundsAndGivesTheStockBack() {
        Order order = service.place(request(null, new OrderItemRequest("sku2441", 2)), null).order();
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));

        Order cancelled = service.cancel(order.getId());

        assertThat(cancelled.getStatus()).isEqualTo(OrderStatus.CANCELLED);
        assertThat(catalog.stockOf("301671")).isEqualTo(5);
        verify(payments).refund(order.getPaymentId());
        verify(events).publish(OrderEvents.ORDER_CANCELLED, cancelled);
    }

    @Test
    void cancellingTwiceIsAConflict() {
        Order order = service.place(request(null, new OrderItemRequest("sku2441", 1)), null).order();
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));
        service.cancel(order.getId());

        assertThatThrownBy(() -> service.cancel(order.getId()))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "ALREADY_CANCELLED");
        // The stock was given back once, not twice.
        assertThat(catalog.stockOf("301671")).isEqualTo(5);
    }
}
