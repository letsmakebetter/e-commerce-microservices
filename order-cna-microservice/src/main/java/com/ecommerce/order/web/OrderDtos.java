package com.ecommerce.order.web;

import java.time.Instant;
import java.util.List;

import com.ecommerce.order.domain.Invoice;
import com.ecommerce.order.domain.Order;
import com.ecommerce.order.domain.OrderItem;
import com.ecommerce.order.domain.OrderStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

/** Request and response bodies. Prices are strings, like the Product Service ("145.99"). */
public final class OrderDtos {

    private OrderDtos() {
    }

    public record OrderItemRequest(
            @NotBlank @Size(max = 100) @Schema(example = "sku2441") String sku,
            @Min(1) @Max(100) @Schema(example = "1") int quantity) {
    }

    public record CreateOrderRequest(
            @NotBlank @Size(max = 200) @Schema(example = "ada@example.com") String customerId,
            @NotEmpty @Size(max = 50) List<@Valid OrderItemRequest> items,
            @Size(max = 100)
            @Schema(description = "Stripe test payment method. pm_card_visa succeeds, pm_card_chargeDeclined is declined.",
                    example = "pm_card_visa")
            String paymentMethod) {
    }

    public record OrderItemResponse(
            String sku, String productId, String title, String unitPrice, int quantity, String lineTotal) {

        static OrderItemResponse from(OrderItem item) {
            return new OrderItemResponse(item.getSku(), item.getProductId(), item.getTitle(),
                    item.getUnitPrice().toPlainString(), item.getQuantity(), item.lineTotal().toPlainString());
        }
    }

    public record OrderResponse(
            String id, String customerId, String status, String total, String currency,
            String paymentId, String failureReason, List<OrderItemResponse> items,
            Instant createdAt, Instant updatedAt) {

        public static OrderResponse from(Order order) {
            return new OrderResponse(order.getId(), order.getCustomerId(), order.getStatus().name(),
                    order.getTotal().toPlainString(), order.getCurrency(), order.getPaymentId(),
                    order.getFailureReason(), order.getItems().stream().map(OrderItemResponse::from).toList(),
                    order.getCreatedAt(), order.getUpdatedAt());
        }
    }

    public record InvoiceResponse(
            @Schema(example = "INV-2026-000042") String number,
            Instant issuedAt, String orderId, String customerId,
            @Schema(allowableValues = {"PAID", "REFUNDED"}) String status,
            List<OrderItemResponse> items, String total, String currency, String paymentId) {

        static InvoiceResponse from(Invoice invoice, Order order) {
            String status = order.getStatus() == OrderStatus.CANCELLED ? "REFUNDED" : "PAID";
            return new InvoiceResponse(invoice.getNumber(), invoice.getIssuedAt(), order.getId(),
                    order.getCustomerId(), status, order.getItems().stream().map(OrderItemResponse::from).toList(),
                    order.getTotal().toPlainString(), order.getCurrency(), order.getPaymentId());
        }
    }
}
