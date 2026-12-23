package com.ecommerce.cart.controller;

import static net.logstash.logback.argument.StructuredArguments.kv;

import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.server.ServerWebExchange;

import com.ecommerce.cart.config.RequestIdFilter;

/**
 * Answers errors in the team's shared format (docs/api-contracts/error-format.md):
 * { "error": { "code", "message" }, "requestId" }
 */
@RestControllerAdvice
public class ErrorHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ErrorHandler.class);

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleStatus(ResponseStatusException ex, ServerWebExchange exchange) {
        HttpStatus status = ex.getStatus();
        String message = ex.getReason() != null ? ex.getReason() : status.getReasonPhrase();
        return error(status, codeFor(status), message, exchange);
    }

    @ExceptionHandler(DataAccessResourceFailureException.class)
    public ResponseEntity<Map<String, Object>> handleStoreDown(DataAccessResourceFailureException ex, ServerWebExchange exchange) {
        LOG.error("Redis is not reachable", kv("requestId", requestId(exchange)), ex);
        return error(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_UNAVAILABLE", "The cart store is not available.", exchange);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> handleOther(Exception ex, ServerWebExchange exchange) {
        LOG.error("Unexpected error", kv("requestId", requestId(exchange)), ex);
        return error(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_SERVER_ERROR", "Something went wrong.", exchange);
    }

    static String codeFor(HttpStatus status) {
        switch (status) {
            case BAD_REQUEST:
                return "VALIDATION_ERROR";
            case UNAUTHORIZED:
                return "UNAUTHENTICATED";
            case FORBIDDEN:
                return "FORBIDDEN";
            case NOT_FOUND:
                return "NOT_FOUND";
            case CONFLICT:
                return "CONFLICT";
            case SERVICE_UNAVAILABLE:
                return "SERVICE_UNAVAILABLE";
            default:
                return status.is4xxClientError() ? status.name() : "INTERNAL_SERVER_ERROR";
        }
    }

    private static String requestId(ServerWebExchange exchange) {
        Object id = exchange.getAttribute(RequestIdFilter.ATTRIBUTE);
        return id == null ? null : id.toString();
    }

    private static ResponseEntity<Map<String, Object>> error(HttpStatus status, String code, String message,
            ServerWebExchange exchange) {
        Map<String, Object> error = new LinkedHashMap<>();
        error.put("code", code);
        error.put("message", message);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", error);
        body.put("requestId", requestId(exchange));
        return ResponseEntity.status(status).body(body);
    }
}
