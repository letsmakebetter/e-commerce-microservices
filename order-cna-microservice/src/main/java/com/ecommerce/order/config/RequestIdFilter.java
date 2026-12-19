package com.ecommerce.order.config;

import java.io.IOException;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

import static net.logstash.logback.argument.StructuredArguments.kv;

/**
 * For every request: keeps the caller's X-Request-Id (or makes one), returns it,
 * puts it in every log line (MDC), writes one request log line and counts the
 * request for Prometheus. Same behaviour as the Product Service.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIdFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Request-Id";
    public static final String MDC_KEY = "requestId";

    private static final Logger ACCESS = LoggerFactory.getLogger("order-service.access");

    /** Called all the time by Docker, Consul and Prometheus. */
    private static final Set<String> QUIET_PATHS = Set.of("/health", "/ready", "/actuator/prometheus");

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
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String incoming = request.getHeader(HEADER);
        String requestId = (incoming == null || incoming.isBlank()) ? UUID.randomUUID().toString() : incoming;
        MDC.put(MDC_KEY, requestId);
        response.setHeader(HEADER, requestId);

        long start = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            long nanos = System.nanoTime() - start;
            int status = response.getStatus();
            String path = request.getRequestURI();
            Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
            String route = pattern == null ? "unmatched" : pattern.toString();

            if (!path.equals("/actuator/prometheus")) {
                Counter.builder("http_requests")
                        .description("HTTP requests answered, by route and status code")
                        .tags("method", request.getMethod(), "route", route, "status", String.valueOf(status))
                        .register(meters)
                        .increment();
                Timer.builder("http_request_duration")
                        .description("Time to answer an HTTP request")
                        .tags("method", request.getMethod(), "route", route)
                        .serviceLevelObjectives(BUCKETS)
                        .register(meters)
                        .record(nanos, TimeUnit.NANOSECONDS);
            }

            String query = request.getQueryString();
            Object[] fields = {
                kv("method", request.getMethod()),
                kv("path", query == null ? path : path + "?" + query),
                kv("status", status),
                kv("durationMs", TimeUnit.NANOSECONDS.toMillis(nanos)),
            };
            if (status >= 500) {
                ACCESS.error("request", fields);
            } else if (QUIET_PATHS.contains(path)) {
                ACCESS.debug("request", fields);
            } else {
                ACCESS.info("request", fields);
            }
            MDC.remove(MDC_KEY);
        }
    }
}
