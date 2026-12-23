package com.ecommerce.order.clients;

/** Outcome of one charge. paymentId can be set even when the charge failed (a declined Stripe intent). */
public record PaymentResult(boolean succeeded, String paymentId, String failureReason) {

    public static PaymentResult paid(String paymentId) {
        return new PaymentResult(true, paymentId, null);
    }

    public static PaymentResult failed(String paymentId, String reason) {
        return new PaymentResult(false, paymentId, reason);
    }
}
