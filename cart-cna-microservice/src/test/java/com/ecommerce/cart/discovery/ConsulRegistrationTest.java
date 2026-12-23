package com.ecommerce.cart.discovery;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.sun.net.httpserver.HttpServer;

/** Registers with a small stand-in for the Consul HTTP API. */
class ConsulRegistrationTest {

    private final List<String> calls = new CopyOnWriteArrayList<>();

    private HttpServer consul;

    @BeforeEach
    void startConsul() throws IOException {
        consul = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        consul.createContext("/", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            calls.add(exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath() + " " + body);
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        consul.start();
    }

    @AfterEach
    void stopConsul() {
        consul.stop(0);
    }

    @Test
    void registersWithHealthCheckAndMetricsTagAndDeregisters() {
        ConsulRegistration registration =
                new ConsulRegistration("http://127.0.0.1:" + consul.getAddress().getPort(), "cart", 8080);

        registration.register().block(Duration.ofSeconds(5));
        registration.stop();

        assertThat(calls).hasSize(2);
        assertThat(calls.get(0))
                .startsWith("PUT /v1/agent/service/register ")
                .contains("\"Name\":\"cart-service\"", "\"metrics\"", "http://cart:8080/ready",
                        "\"metrics_path\":\"/actuator/prometheus\"");
        assertThat(calls.get(1)).startsWith("PUT /v1/agent/service/deregister/cart-service-");
    }

    @Test
    void doesNothingWithoutConsul() {
        ConsulRegistration registration = new ConsulRegistration("", "cart", 8080);

        registration.start();
        registration.stop();

        assertThat(calls).isEmpty();
    }
}
