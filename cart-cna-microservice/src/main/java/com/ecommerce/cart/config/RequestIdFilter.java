package com.ecommerce.cart.config;

import static net.logstash.logback.argument.StructuredArguments.kv;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.HandlerMapping;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import reactor.core.publisher.Mono;

/**
 * For every request: keeps the X-Request-Id sent by the API Gateway (or creates one), returns
 * it, writes one log line and counts the request for Prometheus, with the same metric names as
 * the other services.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIdFilter implements WebFilter {

    public static final String HEADER = "X-Request-Id";
    public static final String ATTRIBUTE = "requestId";

    private static final Logger ACCESS = LoggerFactory.getLogger("cart-service.access");

    private static final String METRICS_PATH = "/actuator/prometheus";

    /** Called every few seconds by Docker, Consul and Prometheus. */
    private static final Set<String> QUIET_PATHS = Set.of("/health", "/ready", METRICS_PATH);

    private static final Duration[] BUCKETS = {
        Duration.ofMillis(5), Duration.ofMillis(10), Duration.ofMillis(25), Duration.ofMillis(50),
        Duration.ofMillis(100), Duration.ofMillis(250), Duration.ofMillis(500), Duration.ofSeconds(1),
        Duration.ofMillis(2500), Duration.ofSeconds(5),
    };

    private final MeterRegistry meters;

    public RequestIdFilter(MeterRegistry meters) {
        this.meters = meters;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String incoming = exchange.getRequest().getHeaders().getFirst(HEADER);
        String requestId = incoming != null && !incoming.isBlank() && incoming.length() <= 128
                ? incoming
                : UUID.randomUUID().toString();
        exchange.getAttributes().put(ATTRIBUTE, requestId);
        exchange.getResponse().getHeaders().set(HEADER, requestId);

        long start = System.nanoTime();
        // Just before the answer is sent: by then the error handlers have set the final status too.
        exchange.getResponse().beforeCommit(() -> Mono.fromRunnable(
                () -> record(exchange, requestId, System.nanoTime() - start)));
        return chain.filter(exchange);
    }

    private void record(ServerWebExchange exchange, String requestId, long nanos) {
        ServerHttpRequest request = exchange.getRequest();
        Integer rawStatus = exchange.getResponse().getRawStatusCode();
        int status = rawStatus == null ? 200 : rawStatus;
        String path = request.getURI().getRawPath();
        // The route template, never the real path: every customer id would become its own time series.
        Object pattern = exchange.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        String route = pattern == null || pattern.toString().equals("/**") ? "unmatched" : pattern.toString();

        if (!METRICS_PATH.equals(path)) {
            Counter.builder("http_requests")
                    .description("HTTP requests answered, by route and status code")
                    .tags("method", request.getMethodValue(), "route", route, "status", String.valueOf(status))
                    .register(meters)
                    .increment();
            Timer.builder("http_request_duration")
                    .description("Time to answer an HTTP request")
                    .tags("method", request.getMethodValue(), "route", route)
                    .serviceLevelObjectives(BUCKETS)
                    .register(meters)
                    .record(nanos, TimeUnit.NANOSECONDS);
        }

        List<Object> values = new ArrayList<>(List.of(
                kv("requestId", requestId),
                kv("method", request.getMethodValue()),
                kv("path", path),
                kv("status", status),
                kv("durationMs", TimeUnit.NANOSECONDS.toMillis(nanos))));
        String userId = request.getHeaders().getFirst("X-User-Id");
        if (userId != null) {
            values.add(kv("userId", userId));
        }
        Object[] fields = values.toArray();
        if (status >= 500) {
            ACCESS.error("request", fields);
        } else if (QUIET_PATHS.contains(path)) {
            ACCESS.debug("request", fields);
        } else {
            ACCESS.info("request", fields);
        }
    }
}
