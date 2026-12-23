package com.ecommerce.order.domain;

public enum OrderStatus {
    /** Stock is reserved, payment not finished yet. */
    PENDING_PAYMENT,
    /** Payment succeeded. */
    PAID,
    /** The card was declined or the provider failed; the stock was given back. */
    PAYMENT_FAILED,
    /** Cancelled by the customer; paid orders are refunded and the stock given back. */
    CANCELLED
}
