package com.ecommerce.order.service;

import java.time.Instant;

import com.ecommerce.order.domain.Invoice;
import com.ecommerce.order.domain.InvoiceRepository;
import com.ecommerce.order.domain.Order;
import com.ecommerce.order.web.ApiException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

@Service
public class InvoiceService {

    private final InvoiceRepository invoices;

    public InvoiceService(InvoiceRepository invoices) {
        this.invoices = invoices;
    }

    /**
     * The invoice of an order that was paid. It is made when the order is paid; asking
     * again returns the same one. An order that was paid before invoices existed gets
     * its invoice the first time somebody asks for it.
     */
    public Invoice forOrder(Order order) {
        if (!order.wasPaid()) {
            throw ApiException.notFound("Order '" + order.getId() + "' was not paid, so it has no invoice");
        }
        return invoices.findByOrderId(order.getId()).orElseGet(() -> create(order));
    }

    private Invoice create(Order order) {
        try {
            return invoices.saveAndFlush(new Invoice(order.getId(), Instant.now()));
        } catch (DataIntegrityViolationException ex) {
            // Another request made it at the same moment.
            return invoices.findByOrderId(order.getId()).orElseThrow(() -> ex);
        }
    }
}
