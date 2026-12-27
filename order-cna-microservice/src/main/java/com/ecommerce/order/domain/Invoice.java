package com.ecommerce.order.domain;

import java.time.Instant;
import java.time.ZoneOffset;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** The invoice of a paid order. Lines and total come from the order, which does not change after payment. */
@Entity
@Table(name = "invoices")
public class Invoice {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id", nullable = false, unique = true, length = 36)
    private String orderId;

    @Column(name = "issued_at", nullable = false)
    private Instant issuedAt;

    protected Invoice() {
    }

    public Invoice(String orderId, Instant issuedAt) {
        this.orderId = orderId;
        this.issuedAt = issuedAt;
    }

    /** For example INV-2026-000042. */
    public String getNumber() {
        return "INV-%d-%06d".formatted(issuedAt.atZone(ZoneOffset.UTC).getYear(), id);
    }

    public String getOrderId() {
        return orderId;
    }

    public Instant getIssuedAt() {
        return issuedAt;
    }
}
