package com.ecommerce.order.web;

import java.net.URI;
import java.util.List;

import com.ecommerce.order.domain.Order;
import com.ecommerce.order.service.InvoiceService;
import com.ecommerce.order.service.OrderService;
import com.ecommerce.order.service.OrderService.PlaceResult;
import com.ecommerce.order.web.OrderDtos.CreateOrderRequest;
import com.ecommerce.order.web.OrderDtos.InvoiceResponse;
import com.ecommerce.order.web.OrderDtos.OrderResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/orders")
@Tag(name = "Orders")
public class OrderController {

    private final OrderService service;
    private final InvoiceService invoices;

    public OrderController(OrderService service, InvoiceService invoices) {
        this.service = service;
        this.invoices = invoices;
    }

    @PostMapping
    @Operation(summary = "Place an order: reserves stock and takes payment",
            description = "201 when paid. 402 PAYMENT_FAILED when the card is declined (the stock is given back). "
                    + "409 OUT_OF_STOCK when an item has too few units. Send the same Idempotency-Key again "
                    + "(for example after a double click) and the first order is returned with 200.")
    public ResponseEntity<OrderResponse> place(
            @Valid @RequestBody CreateOrderRequest request,
            @Parameter(description = "Any unique value per checkout, for example a UUID made by the store UI")
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        PlaceResult result = service.place(request, idempotencyKey);
        OrderResponse body = OrderResponse.from(result.order());
        if (!result.created()) {
            return ResponseEntity.ok(body);
        }
        return ResponseEntity.created(URI.create("/orders/" + body.id())).body(body);
    }

    @GetMapping("/{id}")
    @Operation(summary = "One order")
    public OrderResponse get(@PathVariable String id) {
        return OrderResponse.from(service.get(id));
    }

    @GetMapping
    @Operation(summary = "The orders of one customer, newest first")
    public List<OrderResponse> forCustomer(@RequestParam String customerId) {
        return service.forCustomer(customerId).stream().map(OrderResponse::from).toList();
    }

    @GetMapping("/{id}/invoice")
    @Operation(summary = "The invoice of a paid order",
            description = "404 when the order was not paid. status is REFUNDED after the order was cancelled.")
    public InvoiceResponse invoice(@PathVariable String id) {
        Order order = service.get(id);
        return InvoiceResponse.from(invoices.forOrder(order), order);
    }

    @PostMapping("/{id}/cancel")
    @Operation(summary = "Cancel an order: a paid order is refunded and its stock given back")
    public OrderResponse cancel(@PathVariable String id) {
        return OrderResponse.from(service.cancel(id));
    }
}
