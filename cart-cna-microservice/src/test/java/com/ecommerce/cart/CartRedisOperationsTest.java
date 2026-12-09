package com.ecommerce.cart;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.ReactiveRedisTemplate;
import org.springframework.data.redis.core.ReactiveValueOperations;

import com.ecommerce.cart.model.Cart;
import com.ecommerce.cart.model.CartItem;

import reactor.test.StepVerifier;

/**
 * Integration tests for storing carts in Redis. A Redis server must be running
 * (see README).
 */
@SpringBootTest(classes = CartApplication.class)
class CartRedisOperationsTest {

    private static final String CART_1 = "test-cart-1";
    private static final String CART_2 = "test-cart-2";

    @Autowired
    private ReactiveRedisTemplate<String, Cart> redisTemplate;

    private ReactiveValueOperations<String, Cart> cartOps;

    @BeforeEach
    void setup() {
        cartOps = redisTemplate.opsForValue();
    }

    @AfterEach
    void cleanup() {
        redisTemplate.delete(CART_1, CART_2).block();
    }

    @Test
    void givenCart_whenSet_thenCanBeReadBack() {
        Cart cart = sampleCart(CART_1);

        StepVerifier.create(cartOps.set(CART_1, cart).then(cartOps.get(CART_1)))
                .expectNext(cart)
                .verifyComplete();
    }

    @Test
    void givenCartWithExpiry_whenExpired_thenNotFound() throws InterruptedException {
        StepVerifier.create(cartOps.set(CART_2, sampleCart(CART_2), Duration.ofSeconds(1)))
                .expectNext(true)
                .verifyComplete();

        Thread.sleep(1500L);

        StepVerifier.create(cartOps.get(CART_2))
                .verifyComplete();
    }

    private Cart sampleCart(String customerId) {
        List<CartItem> items = new ArrayList<>();
        items.add(new CartItem("product-1", "SHOE-RUN-42", "Running Shoes", 1, 59.99f, "USD"));
        return new Cart(customerId, items, 59.99f, "USD");
    }
}
