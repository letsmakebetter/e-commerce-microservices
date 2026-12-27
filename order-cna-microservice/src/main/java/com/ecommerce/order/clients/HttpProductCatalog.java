package com.ecommerce.order.clients;

import java.math.BigDecimal;
import java.util.Map;

import com.ecommerce.order.config.OrderProperties;
import com.ecommerce.order.discovery.ServiceLocator;
import com.ecommerce.order.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Calls the Product Service. Its address comes from Consul when Consul is used. */
@Component
public class HttpProductCatalog implements ProductCatalog {

    static final String SERVICE_NAME = "product-service";

    private final RestClient http;
    private final ServiceLocator locator;
    private final String fallbackUrl;

    public HttpProductCatalog(ServiceLocator locator, OrderProperties properties) {
        this.http = HttpClients.builder(2000, 5000).build();
        this.locator = locator;
        this.fallbackUrl = properties.productServiceUrl();
    }

    private String baseUrl() {
        return locator.resolve(SERVICE_NAME, fallbackUrl);
    }

    @Override
    public ProductInfo findBySku(String sku) {
        try {
            JsonNode body = http.get()
                    .uri(baseUrl() + "/api/v1/products/sku/{sku}", sku)
                    .retrieve()
                    .body(JsonNode.class);
            JsonNode product = body == null ? null : body.path("data");
            if (product == null || product.isMissingNode()) {
                throw ApiException.unavailable("The Product Service gave an unexpected answer");
            }
            return new ProductInfo(
                    product.path("_id").asText(),
                    sku,
                    product.path("title").asText(),
                    currentPrice(product),
                    product.path("currency").asText("USD"));
        } catch (HttpClientErrorException ex) {
            if (ex.getStatusCode().value() == 404) {
                throw ApiException.badRequest("UNKNOWN_SKU", "No product has the sku '" + sku + "'");
            }
            throw ApiException.unavailable("The Product Service refused the request");
        } catch (RestClientException ex) {
            throw ApiException.unavailable("The Product Service is not reachable");
        }
    }

    /** The deal price of the sku when it has one, otherwise the normal price. */
    static BigDecimal currentPrice(JsonNode product) {
        JsonNode deal = product.path("dealPrice");
        return new BigDecimal((deal.isMissingNode() || deal.isNull() ? product.path("price") : deal).asText());
    }

    @Override
    public void adjustStock(String productId, int delta) {
        try {
            http.post()
                    .uri(baseUrl() + "/api/v1/products/{id}/stock", productId)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("delta", delta))
                    .retrieve()
                    .toBodilessEntity();
        } catch (HttpClientErrorException ex) {
            if (ex.getStatusCode().value() == 409) {
                throw ApiException.conflict("OUT_OF_STOCK",
                        "Not enough units of product '" + productId + "' in stock",
                        Map.of("productId", productId, "requested", Math.abs(delta)));
            }
            if (ex.getStatusCode().value() == 404) {
                throw ApiException.badRequest("UNKNOWN_PRODUCT", "Product '" + productId + "' does not exist");
            }
            throw ApiException.unavailable("The Product Service refused the stock change");
        } catch (RestClientException ex) {
            throw ApiException.unavailable("The Product Service is not reachable");
        }
    }
}
