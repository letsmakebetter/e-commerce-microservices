package com.ecommerce.order.clients;

/**
 * The Product Service, as the Order Service sees it. The order never reads the
 * catalog database: it asks over HTTP ("database per service").
 */
public interface ProductCatalog {

    /** The product that owns this sku. Throws ApiException 400 UNKNOWN_SKU, or 503 if unreachable. */
    ProductInfo findBySku(String sku);

    /**
     * Changes the stock: negative to reserve, positive to give back.
     * Throws ApiException 409 OUT_OF_STOCK when there are not enough units, or 503 if unreachable.
     */
    void adjustStock(String productId, int delta);
}
