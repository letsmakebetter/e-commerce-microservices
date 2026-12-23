package com.ecommerce.order.discovery;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;

import com.ecommerce.order.config.OrderProperties;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * Finds a healthy instance of another service through Consul, so no address is
 * written in this service's config. Answers are kept for 15 seconds. Without
 * Consul (or when Consul has no healthy instance) the fixed fallback URL is used.
 */
@Component
public class ServiceLocator {

    private static final Logger LOG = LoggerFactory.getLogger("order-service.discovery");
    private static final Duration CACHE_FOR = Duration.ofSeconds(15);

    private final RestClient consul;
    private final Map<String, Cached> cache = new ConcurrentHashMap<>();

    public ServiceLocator(OrderProperties properties) {
        if (properties.consulEnabled()) {
            SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
            factory.setConnectTimeout(1000);
            factory.setReadTimeout(2000);
            this.consul = RestClient.builder().baseUrl(properties.consulUrl()).requestFactory(factory).build();
        } else {
            this.consul = null;
        }
    }

    public String resolve(String serviceName, String fallbackUrl) {
        if (consul == null) {
            return fallbackUrl;
        }
        Cached cached = cache.get(serviceName);
        if (cached == null || cached.expires().isBefore(Instant.now())) {
            cached = new Cached(lookup(serviceName), Instant.now().plus(CACHE_FOR));
            cache.put(serviceName, cached);
        }
        List<String> urls = cached.urls();
        if (urls.isEmpty()) {
            return fallbackUrl;
        }
        return urls.get(ThreadLocalRandom.current().nextInt(urls.size()));
    }

    private List<String> lookup(String serviceName) {
        List<String> urls = new ArrayList<>();
        try {
            JsonNode entries = consul.get()
                    .uri("/v1/health/service/{name}?passing=true", serviceName)
                    .retrieve()
                    .body(JsonNode.class);
            if (entries != null) {
                for (JsonNode entry : entries) {
                    String host = entry.path("Service").path("Address").asText("");
                    if (host.isEmpty()) {
                        host = entry.path("Node").path("Address").asText("");
                    }
                    int port = entry.path("Service").path("Port").asInt(0);
                    if (!host.isEmpty() && port > 0) {
                        urls.add("http://" + host + ":" + port);
                    }
                }
            }
        } catch (Exception ex) {
            LOG.warn("Consul lookup failed, using the fixed address for {}", serviceName);
        }
        return urls;
    }

    private record Cached(List<String> urls, Instant expires) {
    }
}
