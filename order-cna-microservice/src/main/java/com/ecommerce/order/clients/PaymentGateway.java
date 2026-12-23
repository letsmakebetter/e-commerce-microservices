package com.ecommerce.order.clients;

import java.math.BigDecimal;

public interface PaymentGateway {

    /** Charges the amount. Never throws for a declined card: that is a failed PaymentResult. */
    PaymentResult charge(String orderId, BigDecimal amount, String currency, String paymentMethod);

    /** Gives the money back for a paid order. Throws ApiException 503 if the provider is not reachable. */
    void refund(String paymentId);
}
