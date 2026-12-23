package com.ecommerce.order;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;

import com.ecommerce.order.clients.ProductCatalog;
import com.ecommerce.order.clients.ProductInfo;
import com.ecommerce.order.web.ApiException;

/** A Product Service in memory: products by sku and their stock. */
public class FakeCatalog implements ProductCatalog {

    private final Map<String, ProductInfo> bySku = new HashMap<>();
    private final Map<String, Integer> stock = new HashMap<>();
    public int stockCalls;

    public FakeCatalog add(String productId, String sku, String title, String price, int units) {
        bySku.put(sku, new ProductInfo(productId, sku, title, new BigDecimal(price), "USD"));
        stock.put(productId, units);
        return this;
    }

    public int stockOf(String productId) {
        return stock.get(productId);
    }

    @Override
    public ProductInfo findBySku(String sku) {
        ProductInfo product = bySku.get(sku);
        if (product == null) {
            throw ApiException.badRequest("UNKNOWN_SKU", "No product has the sku '" + sku + "'");
        }
        return product;
    }

    @Override
    public void adjustStock(String productId, int delta) {
        stockCalls++;
        int now = stock.get(productId);
        if (now + delta < 0) {
            throw ApiException.conflict("OUT_OF_STOCK", "Not enough units of product '" + productId + "' in stock",
                    Map.of("productId", productId));
        }
        stock.put(productId, now + delta);
    }
}
