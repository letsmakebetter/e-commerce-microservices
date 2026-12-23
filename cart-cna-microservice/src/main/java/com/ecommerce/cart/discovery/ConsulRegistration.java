package com.ecommerce.cart.discovery;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import javax.annotation.PreDestroy;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;

import reactor.core.Disposable;
import reactor.core.publisher.Mono;
import reactor.util.retry.Retry;

/**
 * Registers this service in Consul as "cart-service", with a health check on /ready and the
 * "metrics" tag so Prometheus scrapes /actuator/prometheus. Retries in the background while
 * Consul is not up; deregisters on shutdown. Without CONSUL_URL nothing is registered.
 */
@Component
public class ConsulRegistration {

    private static final Logger LOG = LoggerFactory.getLogger(ConsulRegistration.class);

    static final String SERVICE_NAME = "cart-service";

    private final String consulUrl;
    private final String address;
    private final int port;
    private final String serviceId;
    private final WebClient consul;

    private volatile Disposable attempts;
    private volatile boolean registered;

    ConsulRegistration(@Value("${consul.url:}") String consulUrl,
            @Value("${service.address:localhost}") String address,
            @Value("${service.port:8080}") int port) {
        this.consulUrl = consulUrl;
        this.address = address;
        this.port = port;
        String host = System.getenv("HOSTNAME");
        this.serviceId = SERVICE_NAME + "-" + (host == null || host.isBlank() ? "local" : host);
        this.consul = WebClient.create(consulUrl);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        if (consulUrl.isBlank()) {
            LOG.info("no CONSUL_URL set: not registering with Consul");
            return;
        }
        attempts = register()
                .doOnError(ex -> LOG.warn("Consul not reachable, trying again"))
                .retryWhen(Retry.backoff(Long.MAX_VALUE, Duration.ofSeconds(1)).maxBackoff(Duration.ofSeconds(30)))
                .subscribe();
    }

    Mono<Void> register() {
        return consul.put().uri("/v1/agent/service/register")
                .bodyValue(registration())
                .retrieve()
                .toBodilessEntity()
                .timeout(Duration.ofSeconds(3))
                .doOnSuccess(response -> {
                    registered = true;
                    LOG.info("registered with Consul as {}", serviceId);
                })
                .then();
    }

    Map<String, Object> registration() {
        return Map.of(
                "ID", serviceId,
                "Name", SERVICE_NAME,
                "Address", address,
                "Port", port,
                "Tags", List.of("java", "spring-boot", "cart", "metrics"),
                "Meta", Map.of("version", "1.0.0", "metrics_path", "/actuator/prometheus"),
                "Check", Map.of(
                        "Name", "cart-service ready",
                        "HTTP", "http://" + address + ":" + port + "/ready",
                        "Method", "GET",
                        "Interval", "10s",
                        "Timeout", "3s",
                        "DeregisterCriticalServiceAfter", "1m"));
    }

    @PreDestroy
    public void stop() {
        if (attempts != null) {
            attempts.dispose();
        }
        if (!registered) {
            return;
        }
        try {
            consul.put().uri("/v1/agent/service/deregister/{id}", serviceId)
                    .retrieve()
                    .toBodilessEntity()
                    .block(Duration.ofSeconds(3));
            LOG.info("deregistered from Consul");
        } catch (RuntimeException ex) {
            LOG.warn("could not deregister from Consul");
        }
    }
}
