package com.ecommerce.cart;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.actuate.metrics.AutoConfigureMetrics;
import org.springframework.boot.test.autoconfigure.web.reactive.AutoConfigureWebTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.core.ReactiveRedisTemplate;
import org.springframework.data.redis.core.ReactiveValueOperations;
import org.springframework.http.MediaType;
import org.springframework.test.web.reactive.server.WebTestClient;

import com.ecommerce.cart.model.Cart;

import reactor.core.publisher.Mono;

/** The HTTP answers of the service. Redis is replaced by a mock, so no server is needed. */
@SpringBootTest(classes = {CartApplication.class, CartApiTest.MockedStore.class},
        properties = "spring.main.allow-bean-definition-overriding=true")
@AutoConfigureWebTestClient
@AutoConfigureMetrics
class CartApiTest {

    @TestConfiguration
    static class MockedStore {

        @SuppressWarnings("unchecked")
        final ReactiveValueOperations<String, Cart> operations = mock(ReactiveValueOperations.class);

        /** Replaces the template of CartConfig. */
        @Bean
        @SuppressWarnings("unchecked")
        ReactiveRedisTemplate<String, Cart> redisOperations() {
            ReactiveRedisTemplate<String, Cart> template = mock(ReactiveRedisTemplate.class);
            when(template.opsForValue()).thenReturn(operations);
            return template;
        }
    }

    @Autowired
    private WebTestClient client;

    @Autowired
    private MockedStore store;

    @BeforeEach
    void setup() {
        reset(store.operations);
        when(store.operations.set(any(), any())).thenReturn(Mono.just(true));
    }

    private WebTestClient.ResponseSpec save(String json) {
        return client.post().uri("/cart").contentType(MediaType.APPLICATION_JSON).bodyValue(json).exchange();
    }

    @Test
    void theTotalIsCalculatedByTheService() {
        save("{\"customerId\":\"user-1\",\"total\":1,\"items\":[{\"sku\":\"a\",\"quantity\":2,\"price\":10.5}]}")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.customerId").isEqualTo("user-1")
                .jsonPath("$.total").isEqualTo(21.0);
    }

    @Test
    void invalidCartsAreRefusedInTheSharedErrorFormat() {
        for (String body : new String[] {"{}", "{\"customerId\":\"a\",\"items\":[{\"quantity\":0}]}", "{\"a\":"}) {
            save(body).expectStatus().isBadRequest()
                    .expectBody()
                    .jsonPath("$.error.code").isEqualTo("VALIDATION_ERROR")
                    .jsonPath("$.requestId").isNotEmpty();
        }
    }

    @Test
    void theRequestIdOfTheCallerIsKept() {
        when(store.operations.get(eq("user-1"))).thenReturn(Mono.empty());
        client.get().uri("/cart/user-1").header("X-Request-Id", "trace-1").exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Request-Id", "trace-1");
    }

    @Test
    void aStoreThatIsDownAnswers503() {
        when(store.operations.get(any())).thenReturn(Mono.error(new DataAccessResourceFailureException("down")));
        client.get().uri("/cart/user-1").exchange()
                .expectStatus().isEqualTo(503)
                .expectBody().jsonPath("$.error.code").isEqualTo("SERVICE_UNAVAILABLE");
    }

    @Test
    void healthUsesTheNameRegisteredInConsul() {
        client.get().uri("/health").exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.status").isEqualTo("ok")
                .jsonPath("$.service").isEqualTo("cart-service");
    }

    @Test
    void metricsCountRequestsByRouteTemplate() {
        when(store.operations.get(any())).thenReturn(Mono.empty());
        client.get().uri("/cart/secret-customer").exchange().expectStatus().isOk();
        client.get().uri("/nothing/here").exchange().expectStatus().isNotFound();

        String metrics = client.get().uri("/actuator/prometheus").exchange()
                .expectStatus().isOk()
                .expectBody(String.class).returnResult().getResponseBody();

        assertThat(metrics)
                .containsPattern("http_requests_total\\{method=\"GET\",route=\"/cart/\\{customerId}\",status=\"200\",} ")
                .containsPattern("http_requests_total\\{method=\"GET\",route=\"unmatched\",status=\"404\",} ")
                .contains("http_request_duration_seconds_bucket")
                .doesNotContain("secret-customer");
    }
}
