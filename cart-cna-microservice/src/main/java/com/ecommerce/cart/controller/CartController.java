package com.ecommerce.cart.controller;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.ReactiveRedisTemplate;
import org.springframework.data.redis.core.ReactiveValueOperations;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import com.ecommerce.cart.model.Cart;
import com.ecommerce.cart.model.CartItem;

import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@CrossOrigin
@RestController
public class CartController {

    private static final Logger LOG = LoggerFactory.getLogger(CartController.class);

    private final ReactiveRedisTemplate<String, Cart> redisTemplate;

    private final ReactiveValueOperations<String, Cart> cartOps;

    CartController(ReactiveRedisTemplate<String, Cart> redisTemplate) {
        this.redisTemplate = redisTemplate;
        this.cartOps = this.redisTemplate.opsForValue();
    }

    @GetMapping("/")
    public Map<String, String> index() {
        return Map.of("name", "Cart API", "version", "1.0.0");
    }

    @GetMapping("/cart")
    public Flux<Cart> list() {
        return redisTemplate.keys("*")
                .flatMap(cartOps::get);
    }

    @GetMapping("/cart/{customerId}")
    public Mono<Cart> findById(@PathVariable String customerId) {
        return cartOps.get(customerId);
    }

    /**
     * Creates or replaces the cart of a customer. The total is always calculated here.
     */
    @PostMapping("/cart")
    public Mono<Cart> save(@RequestBody Cart cart) {
        if (cart.getCustomerId() == null || cart.getCustomerId().isBlank()) {
            return Mono.error(new ResponseStatusException(HttpStatus.BAD_REQUEST, "customerId is required"));
        }
        List<CartItem> items = cart.getItems() == null ? new ArrayList<>() : cart.getItems();
        float total = 0;
        for (CartItem item : items) {
            if (item.getQuantity() <= 0) {
                return Mono.error(new ResponseStatusException(HttpStatus.BAD_REQUEST, "quantity must be greater than 0"));
            }
            total += item.getPrice() * item.getQuantity();
        }
        cart.setItems(items);
        cart.setTotal(total);
        LOG.info("Saving cart for customer {}", cart.getCustomerId());
        return cartOps.set(cart.getCustomerId(), cart).thenReturn(cart);
    }

    @DeleteMapping("/cart/{customerId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public Mono<Void> delete(@PathVariable String customerId) {
        LOG.info("Deleting cart for customer {}", customerId);
        return cartOps.delete(customerId).then();
    }
}
