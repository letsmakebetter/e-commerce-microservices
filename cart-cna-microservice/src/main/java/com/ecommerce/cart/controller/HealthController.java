package com.ecommerce.cart.controller;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.data.redis.connection.ReactiveRedisConnection;
import org.springframework.data.redis.connection.ReactiveRedisConnectionFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import reactor.core.publisher.Mono;

/**
 * Health endpoints in the team's shared format. /health says the service is running,
 * /ready also checks that Redis answers.
 */
@RestController
public class HealthController {

    private static final String VERSION = "1.0.0";

    private final ReactiveRedisConnectionFactory connectionFactory;

    private final Instant startedAt = Instant.now();

    HealthController(ReactiveRedisConnectionFactory connectionFactory) {
        this.connectionFactory = connectionFactory;
    }

    @GetMapping("/health")
    public Mono<Map<String, Object>> health() {
        return Mono.just(body("ok", null));
    }

    @GetMapping("/ready")
    public Mono<ResponseEntity<Map<String, Object>>> ready() {
        return Mono.usingWhen(
                        Mono.fromSupplier(connectionFactory::getReactiveConnection),
                        ReactiveRedisConnection::ping,
                        ReactiveRedisConnection::closeLater)
                .map(pong -> "up")
                .timeout(Duration.ofSeconds(2))
                .onErrorReturn("down")
                .defaultIfEmpty("down")
                .map(redis -> {
                    boolean up = "up".equals(redis);
                    return ResponseEntity.status(up ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
                            .body(body(up ? "ok" : "degraded", Map.of("redis", redis)));
                });
    }

    private Map<String, Object> body(String status, Map<String, String> dependencies) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", status);
        body.put("service", "cart-service");
        body.put("version", VERSION);
        body.put("uptimeSeconds", Duration.between(startedAt, Instant.now()).getSeconds());
        if (dependencies != null) {
            body.put("dependencies", dependencies);
        }
        body.put("timestamp", Instant.now().toString());
        return body;
    }
}
