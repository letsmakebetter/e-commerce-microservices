package com.ecommerce.order.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import com.ecommerce.order.config.OrderProperties;
import com.ecommerce.order.config.RequestIdFilter;
import com.ecommerce.order.domain.Order;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;

/**
 * Sends order events to the same RabbitMQ exchange as the Product Service
 * ("ecommerce.events", topic), in the same envelope (docs/api-contracts/events.md).
 * Like there, a broker that is down never fails the order: a warning is logged.
 */
@Component
public class OrderEvents {

    public static final String ORDER_PAID = "order.paid";
    public static final String ORDER_PAYMENT_FAILED = "order.payment_failed";
    public static final String ORDER_CANCELLED = "order.cancelled";

    private static final Logger LOG = LoggerFactory.getLogger("order-service.messaging");

    private final RabbitTemplate rabbit;
    private final OrderProperties properties;
    private final ObjectMapper json;

    public OrderEvents(RabbitTemplate rabbit, OrderProperties properties, ObjectMapper json) {
        this.rabbit = rabbit;
        this.properties = properties;
        this.json = json;
    }

    public void publish(String type, Order order) {
        if (!properties.eventsEnabled()) {
            return;
        }
        String eventId = UUID.randomUUID().toString();
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("customerId", order.getCustomerId());
        data.put("status", order.getStatus().name());
        data.put("total", order.getTotal().toPlainString());
        data.put("currency", order.getCurrency());
        data.put("items", order.getItems().stream()
                .map(item -> Map.of("sku", item.getSku(), "quantity", item.getQuantity()))
                .toList());

        Map<String, Object> event = new LinkedHashMap<>();
        event.put("eventId", eventId);
        event.put("type", type);
        event.put("occurredAt", Instant.now().truncatedTo(ChronoUnit.MILLIS).toString());
        event.put("source", "order-service");
        event.put("requestId", requestId);
        event.put("orderId", order.getId());
        event.put("data", data);

        try {
            MessageProperties props = new MessageProperties();
            props.setContentType(MessageProperties.CONTENT_TYPE_JSON);
            props.setDeliveryMode(MessageDeliveryMode.PERSISTENT);
            props.setMessageId(eventId);
            props.setType(type);
            props.setAppId("order-service");
            if (requestId != null) {
                props.setCorrelationId(requestId);
            }
            byte[] body = json.writeValueAsString(event).getBytes(StandardCharsets.UTF_8);
            rabbit.send(properties.eventsExchange(), type, new Message(body, props));
            LOG.info("event sent: {} for order {}", type, order.getId());
        } catch (Exception ex) {
            LOG.warn("event not sent: {} for order {} ({})", type, order.getId(), ex.getMessage());
        }
    }

}
