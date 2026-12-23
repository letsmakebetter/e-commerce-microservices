package com.ecommerce.order.clients;

import com.ecommerce.order.config.RequestIdFilter;
import org.slf4j.MDC;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** Small helpers shared by the HTTP clients. */
final class HttpClients {

    private HttpClients() {
    }

    /** Sends the current request id on, so one request can be followed across services. */
    static final ClientHttpRequestInterceptor REQUEST_ID = (request, body, execution) -> {
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);
        if (requestId != null) {
            request.getHeaders().set(RequestIdFilter.HEADER, requestId);
        }
        return execution.execute(request, body);
    };

    static RestClient.Builder builder(int connectTimeoutMs, int readTimeoutMs) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(connectTimeoutMs);
        factory.setReadTimeout(readTimeoutMs);
        return RestClient.builder().requestFactory(factory).requestInterceptor(REQUEST_ID);
    }
}
