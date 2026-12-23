package com.ecommerce.order.config;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Settings under "order:" in application.yml, read from the environment. */
@ConfigurationProperties(prefix = "order")
public record OrderProperties(
        String version,
        String productServiceUrl,
        boolean eventsEnabled,
        String eventsExchange,
        String stripeSecretKey,
        String stripeUrl,
        String consulUrl,
        String serviceAddress,
        int servicePort,
        List<String> corsOrigins) {

    public boolean stripeEnabled() {
        return stripeSecretKey != null && !stripeSecretKey.isBlank();
    }

    public boolean consulEnabled() {
        return consulUrl != null && !consulUrl.isBlank();
    }
}
