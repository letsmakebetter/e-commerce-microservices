package com.ecommerce.order.clients;

import com.ecommerce.order.config.OrderProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class PaymentConfig {

    private static final Logger LOG = LoggerFactory.getLogger("order-service.payments");

    /** Stripe when a key is set, otherwise the simulated gateway. */
    @Bean
    public PaymentGateway paymentGateway(OrderProperties properties) {
        if (properties.stripeEnabled()) {
            LOG.info("payments go to Stripe (test mode)");
            return new StripePaymentGateway(properties.stripeUrl(), properties.stripeSecretKey());
        }
        LOG.info("no STRIPE_SECRET_KEY set: payments are simulated");
        return new SimulatedPaymentGateway();
    }
}
