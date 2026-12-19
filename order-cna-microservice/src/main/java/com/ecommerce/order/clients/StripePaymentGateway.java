package com.ecommerce.order.clients;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Locale;

import com.ecommerce.order.web.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Stripe in test mode, through its REST API (a PaymentIntent confirmed at once).
 * Only test keys (sk_test_...) belong here: test mode moves no real money.
 */
public class StripePaymentGateway implements PaymentGateway {

    private static final Logger LOG = LoggerFactory.getLogger("order-service.payments");

    private final RestClient http;
    private final ObjectMapper json = new ObjectMapper();

    public StripePaymentGateway(String baseUrl, String secretKey) {
        this.http = HttpClients.builder(3000, 10000)
                .baseUrl(baseUrl)
                .defaultHeader("Authorization", "Bearer " + secretKey)
                .build();
    }

    @Override
    public PaymentResult charge(String orderId, BigDecimal amount, String currency, String paymentMethod) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        // Stripe counts in the smallest unit: 145.99 USD is 14599 cents.
        form.add("amount", amount.setScale(2, RoundingMode.HALF_UP).movePointRight(2).toBigIntegerExact().toString());
        form.add("currency", currency.toLowerCase(Locale.ROOT));
        form.add("payment_method", paymentMethod);
        form.add("confirm", "true");
        form.add("automatic_payment_methods[enabled]", "true");
        form.add("automatic_payment_methods[allow_redirects]", "never");
        form.add("metadata[order_id]", orderId);
        try {
            JsonNode intent = http.post()
                    .uri("/v1/payment_intents")
                    // The same order is never charged twice, even if this call is retried.
                    .header("Idempotency-Key", "order-" + orderId)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(JsonNode.class);
            String id = intent == null ? null : intent.path("id").asText(null);
            String status = intent == null ? "" : intent.path("status").asText("");
            if ("succeeded".equals(status)) {
                return PaymentResult.paid(id);
            }
            return PaymentResult.failed(id, "Payment not completed (status " + status + ")");
        } catch (HttpClientErrorException ex) {
            // 402: the card was declined. The body says why.
            JsonNode error = readError(ex.getResponseBodyAsString());
            String message = error.path("message").asText("The payment was refused");
            String intentId = error.path("payment_intent").path("id").asText(null);
            return PaymentResult.failed(intentId, message);
        } catch (RestClientException ex) {
            LOG.warn("Stripe not reachable", ex);
            return PaymentResult.failed(null, "The payment provider is not reachable");
        }
    }

    @Override
    public void refund(String paymentId) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("payment_intent", paymentId);
        try {
            http.post()
                    .uri("/v1/refunds")
                    .header("Idempotency-Key", "refund-" + paymentId)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException ex) {
            LOG.warn("Stripe refund failed", ex);
            throw ApiException.unavailable("The refund could not be made, try again later");
        }
    }

    private JsonNode readError(String body) {
        try {
            return json.readTree(body).path("error");
        } catch (Exception ex) {
            return json.createObjectNode();
        }
    }
}
