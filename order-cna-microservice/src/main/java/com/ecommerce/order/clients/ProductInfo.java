package com.ecommerce.order.clients;

import java.math.BigDecimal;

/** What the Order Service needs to know about a product, read from the Product Service. */
public record ProductInfo(String productId, String sku, String title, BigDecimal price, String currency) {
}
