package com.ecommerce.order.web;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import com.ecommerce.order.config.OrderProperties;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Health in the shape every service of the platform uses. */
@RestController
@Tag(name = "System")
public class HealthController {

    private final JdbcTemplate jdbc;
    private final OrderProperties properties;
    private final Instant startedAt = Instant.now();

    public HealthController(JdbcTemplate jdbc, OrderProperties properties) {
        this.jdbc = jdbc;
        this.properties = properties;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        boolean database = databaseUp();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", database ? "ok" : "degraded");
        body.put("service", "order-service");
        body.put("version", properties.version());
        body.put("uptimeSeconds", Duration.between(startedAt, Instant.now()).toSeconds());
        body.put("dependencies", Map.of("mysql", database ? "up" : "down"));
        return ResponseEntity.status(database ? 200 : 503).body(body);
    }

    @GetMapping("/ready")
    public ResponseEntity<Map<String, Object>> ready() {
        boolean database = databaseUp();
        return ResponseEntity.status(database ? 200 : 503).body(Map.of("ready", database));
    }

    private boolean databaseUp() {
        try {
            jdbc.queryForObject("SELECT 1", Integer.class);
            return true;
        } catch (Exception ex) {
            return false;
        }
    }
}
