package com.ecommerce.order.clients;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class HttpProductCatalogTest {

    private final ObjectMapper json = new ObjectMapper();

    private String priceOf(String product) throws Exception {
        return HttpProductCatalog.currentPrice(json.readTree(product)).toPlainString();
    }

    @Test
    void aDealPriceIsUsedWhenThereIsOne() throws Exception {
        assertThat(priceOf("{\"price\": \"145.99\", \"dealPrice\": \"109.49\"}")).isEqualTo("109.49");
        assertThat(priceOf("{\"price\": \"145.99\", \"dealPrice\": null}")).isEqualTo("145.99");
        assertThat(priceOf("{\"price\": \"145.99\"}")).isEqualTo("145.99");
    }
}
