package com.ecommerce.order.clients;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * Used when no STRIPE_SECRET_KEY is set, so the platform runs without a Stripe
 * account. It answers like Stripe's test cards: pm_card_visa succeeds, a
 * payment method containing "chargeDeclined" is declined.
 */
public class SimulatedPaymentGateway implements PaymentGateway {

    @Override
    public PaymentResult charge(String orderId, BigDecimal amount, String currency, String paymentMethod) {
        String paymentId = "sim_" + UUID.randomUUID();
        if (paymentMethod != null && paymentMethod.contains("chargeDeclined")) {
            return PaymentResult.failed(paymentId, "Your card was declined.");
        }
        return PaymentResult.paid(paymentId);
    }

    @Override
    public void refund(String paymentId) {
        // Nothing to give back: no real money moved.
    }
}
