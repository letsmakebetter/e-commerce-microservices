package com.ecommerce.order;

import com.ecommerce.order.clients.ProductCatalog;
import com.ecommerce.order.domain.InvoiceRepository;
import com.ecommerce.order.domain.OrderRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The HTTP API with the real Spring context, an in-memory database and a stub Product Service. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:orders;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "order.events-enabled=false",
})
@AutoConfigureMockMvc
class OrderApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private OrderRepository orders;

    @Autowired
    private InvoiceRepository invoices;

    @Autowired
    private ObjectMapper json;

    @MockBean
    private ProductCatalog catalog;

    private final FakeCatalog fake = new FakeCatalog()
            .add("301671", "sku2441", "Evening Platform Pumps", "145.99", 10);

    @BeforeEach
    void setUp() {
        invoices.deleteAll();
        orders.deleteAll();
        when(catalog.findBySku(anyString())).thenAnswer(call -> fake.findBySku(call.<String>getArgument(0)));
        doAnswer(call -> {
            fake.adjustStock(call.<String>getArgument(0), call.<Integer>getArgument(1));
            return null;
        }).when(catalog).adjustStock(anyString(), anyInt());
    }

    private static final String ORDER = """
            {"customerId": "ada@example.com", "items": [{"sku": "sku2441", "quantity": 2}]}
            """;

    private JsonNode body(MvcResult result) throws Exception {
        return json.readTree(result.getResponse().getContentAsString());
    }

    @Test
    void placingAnOrderAnswers201WithThePaidOrder() throws Exception {
        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(ORDER)
                        .header("X-Request-Id", "trace-order-1"))
                .andExpect(status().isCreated())
                .andExpect(header().string("X-Request-Id", "trace-order-1"))
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.status").value("PAID"))
                .andExpect(jsonPath("$.total").value("291.98"))
                .andExpect(jsonPath("$.currency").value("USD"))
                .andExpect(jsonPath("$.items[0].sku").value("sku2441"))
                .andExpect(jsonPath("$.items[0].unitPrice").value("145.99"));
    }

    @Test
    void anOrderCanBeReadAndListedAndCancelled() throws Exception {
        String id = body(mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(ORDER))
                .andReturn()).path("id").asText();

        mvc.perform(get("/orders/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id));
        mvc.perform(get("/orders").param("customerId", "ada@example.com"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(id));
        mvc.perform(post("/orders/" + id + "/cancel"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        mvc.perform(post("/orders/" + id + "/cancel"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("ALREADY_CANCELLED"));
    }

    @Test
    void aPaidOrderHasOneInvoiceThatShowsARefund() throws Exception {
        String id = body(mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(ORDER))
                .andReturn()).path("id").asText();
        assertThat(invoices.count()).isEqualTo(1);

        String number = body(mvc.perform(get("/orders/" + id + "/invoice"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.orderId").value(id))
                .andExpect(jsonPath("$.status").value("PAID"))
                .andExpect(jsonPath("$.total").value("291.98"))
                .andExpect(jsonPath("$.items[0].lineTotal").value("291.98"))
                .andReturn()).path("number").asText();
        assertThat(number).matches("INV-\\d{4}-\\d{6}");

        mvc.perform(post("/orders/" + id + "/cancel")).andExpect(status().isOk());
        mvc.perform(get("/orders/" + id + "/invoice"))
                .andExpect(jsonPath("$.number").value(number))
                .andExpect(jsonPath("$.status").value("REFUNDED"));

        // A paid order without an invoice (older than this feature) gets one when it is asked for.
        invoices.deleteAll();
        mvc.perform(get("/orders/" + id + "/invoice")).andExpect(status().isOk());
        assertThat(invoices.count()).isEqualTo(1);
    }

    @Test
    void theSameIdempotencyKeyTwiceReturnsTheFirstOrderWith200() throws Exception {
        String first = body(mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(ORDER)
                        .header("Idempotency-Key", "checkout-42"))
                .andExpect(status().isCreated())
                .andReturn()).path("id").asText();

        String second = body(mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(ORDER)
                        .header("Idempotency-Key", "checkout-42"))
                .andExpect(status().isOk())
                .andReturn()).path("id").asText();

        assertThat(second).isEqualTo(first);
        assertThat(orders.count()).isEqualTo(1);
    }

    @Test
    void aDeclinedCardIs402AndTheFailedOrderIsKept() throws Exception {
        String declined = """
                {"customerId": "ada@example.com", "items": [{"sku": "sku2441", "quantity": 1}],
                 "paymentMethod": "pm_card_chargeDeclined"}
                """;
        JsonNode error = body(mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(declined))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.error.code").value("PAYMENT_FAILED"))
                .andReturn());

        String orderId = error.path("error").path("details").path("orderId").asText();
        mvc.perform(get("/orders/" + orderId))
                .andExpect(jsonPath("$.status").value("PAYMENT_FAILED"));
        mvc.perform(post("/orders/" + orderId + "/cancel")).andExpect(status().isOk());
        mvc.perform(get("/orders/" + orderId + "/invoice"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void outOfStockIs409() throws Exception {
        String tooMany = """
                {"customerId": "ada@example.com", "items": [{"sku": "sku2441", "quantity": 99}]}
                """;
        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(tooMany))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("OUT_OF_STOCK"));
    }

    @Test
    void invalidInputIs400WithTheFieldNames() throws Exception {
        String invalid = """
                {"customerId": "", "items": [{"sku": "sku2441", "quantity": 0}]}
                """;
        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content(invalid)
                        .header("X-Request-Id", "trace-bad-1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.error.details").isArray())
                .andExpect(jsonPath("$.requestId").value("trace-bad-1"));
    }

    @Test
    void malformedJsonIs400() throws Exception {
        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content("{not json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"));
    }

    @Test
    void anUnknownOrderIs404() throws Exception {
        mvc.perform(get("/orders/no-such-order"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    @Test
    void healthReportsTheDatabase() throws Exception {
        mvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.service").value("order-service"))
                .andExpect(jsonPath("$.dependencies.mysql").value("up"));
        mvc.perform(get("/ready"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ready").value(true));
    }
}
