package com.ecommerce.order.messaging;

import com.ecommerce.order.config.OrderProperties;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class MessagingConfig {

    /** Declared when the first connection opens. The Product Service declares the same exchange. */
    @Bean
    public TopicExchange eventsExchange(OrderProperties properties) {
        return new TopicExchange(properties.eventsExchange(), true, false);
    }
}
