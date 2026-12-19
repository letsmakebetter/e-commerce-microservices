package com.ecommerce.order.discovery;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import com.ecommerce.order.config.OrderProperties;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Registers this service in Consul as "order-service", with a health check on
 * /ready and the "metrics" tag so Prometheus scrapes /actuator/prometheus.
 * Retries in the background while Consul is not up; deregisters on shutdown.
 */
@Component
public class ConsulRegistration {

    private static final Logger LOG = LoggerFactory.getLogger("order-service.discovery");
    static final String SERVICE_NAME = "order-service";

    private final OrderProperties properties;
    private final RestClient consul;
    private final String serviceId;
    private final ScheduledExecutorService retry = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "consul-registration");
        thread.setDaemon(true);
        return thread;
    });
    private volatile boolean registered;

    public ConsulRegistration(OrderProperties properties) {
        this.properties = properties;
        this.serviceId = SERVICE_NAME + "-" + hostname();
        if (properties.consulEnabled()) {
            SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
            factory.setConnectTimeout(2000);
            factory.setReadTimeout(3000);
            this.consul = RestClient.builder().baseUrl(properties.consulUrl()).requestFactory(factory).build();
        } else {
            this.consul = null;
        }
    }

    Map<String, Object> registration() {
        String address = properties.serviceAddress();
        int port = properties.servicePort();
        Map<String, Object> check = new LinkedHashMap<>();
        check.put("Name", "order-service ready");
        check.put("HTTP", "http://" + address + ":" + port + "/ready");
        check.put("Method", "GET");
        check.put("Interval", "10s");
        check.put("Timeout", "3s");
        check.put("DeregisterCriticalServiceAfter", "1m");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("ID", serviceId);
        body.put("Name", SERVICE_NAME);
        body.put("Address", address);
        body.put("Port", port);
        body.put("Tags", List.of("java", "spring-boot", "orders", "metrics"));
        body.put("Meta", Map.of("version", properties.version(), "metrics_path", "/actuator/prometheus"));
        body.put("Check", check);
        return body;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        if (consul == null) {
            LOG.info("no CONSUL_URL set: not registering with Consul");
            return;
        }
        attempt(1);
    }

    private void attempt(int delaySeconds) {
        try {
            consul.put().uri("/v1/agent/service/register").body(registration()).retrieve().toBodilessEntity();
            registered = true;
            LOG.info("registered with Consul as {}", serviceId);
        } catch (Exception ex) {
            int next = Math.min(delaySeconds * 2, 30);
            LOG.warn("Consul not reachable, trying again in {} s", next);
            retry.schedule(() -> attempt(next), next, TimeUnit.SECONDS);
        }
    }

    @PreDestroy
    public void stop() {
        retry.shutdownNow();
        if (consul == null || !registered) {
            return;
        }
        try {
            consul.put().uri("/v1/agent/service/deregister/{id}", serviceId).retrieve().toBodilessEntity();
            LOG.info("deregistered from Consul");
        } catch (Exception ex) {
            LOG.warn("could not deregister from Consul");
        }
    }

    private static String hostname() {
        String name = System.getenv("HOSTNAME");
        return name == null || name.isBlank() ? "local" : name;
    }
}
