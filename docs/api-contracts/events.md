# Product events (RabbitMQ)

Proposed by: Deniz Sismanyazici (Product Catalog + Search)
Status: **implemented by the Product Service, needs team review**

How it works and why: [`../architecture/messaging-and-discovery.md`](../architecture/messaging-and-discovery.md).

## Where events go

| | |
| --- | --- |
| Broker | RabbitMQ, `amqp://guest:guest@rabbitmq:5672/` inside Docker |
| Exchange | `ecommerce.events`, type **topic**, durable |
| Routing key | the event type, for example `product.stock_changed` |
| Body | JSON, `content_type: application/json`, persistent |
| AMQP `correlation_id` | the `X-Request-Id` of the HTTP request that caused the event |

## Event envelope

```json
{
  "eventId": "6b1d8f9e-2f0a-4c55-9b55-0d9c2d1b7a10",
  "type": "product.stock_changed",
  "occurredAt": "2026-12-19T19:37:40.725Z",
  "source": "product-service",
  "requestId": "demo-ev",
  "productId": "301671",
  "data": { "stock": 2, "delta": -1 }
}
```

- `eventId` - unique. A listener that must not act twice keeps the ids it has
  already handled.
- `requestId` - the same id as in the HTTP logs, so one shopper action can be
  followed from the gateway, through RabbitMQ, to every listener in Grafana.
- `data` - a small summary. For anything else, call
  `GET /api/v1/products/{productId}`: that always gives the current state.

## Event types

| Type | When | `data` |
| --- | --- | --- |
| `product.created` | a product was created | `title`, `price` (string), `currency`, `stock` |
| `product.updated` | `PUT` or `PATCH` on a product | same as created |
| `product.deleted` | a product was deleted | `{}` |
| `product.stock_changed` | `POST /api/v1/products/{id}/stock` | `stock` (new value), `delta` |
| `product.out_of_stock` | a reservation took the stock to 0 | `{}` |

Events are sent **after** the change is committed. A change that was
rejected (409, 404, 400) sends nothing.

## Order events (Order Service)

Same exchange and envelope, with `orderId` instead of `productId`:

| Type | When | `data` |
| --- | --- | --- |
| `order.paid` | an order was paid | `customerId`, `status`, `total` (string), `currency`, `items` (`sku`, `quantity`) |
| `order.payment_failed` | the card was declined; the stock was given back | same |
| `order.cancelled` | an order was cancelled; paid orders were refunded | same |

A listener for all order events binds to `order.*`.

## Listening from another service

1. Declare a durable queue of your own, named `<service>.<purpose>`, for
   example `cart-service.stock-updates`. Never consume from another service's
   queue.
2. Bind it to `ecommerce.events` with the keys you need: one type
   (`product.out_of_stock`) or all product events (`product.*`).
3. Acknowledge after the work is done. Do not acknowledge before, or a crash
   loses the message.
4. Expect duplicates and late messages. Look the product up again if order
   matters.

Spring Boot (Cart / Order Service), with `spring-boot-starter-amqp`:

```java
@Bean Queue stockQueue() { return QueueBuilder.durable("cart-service.stock-updates").build(); }
@Bean TopicExchange events() { return new TopicExchange("ecommerce.events", true, false); }
@Bean Binding outOfStock(Queue stockQueue, TopicExchange events) {
    return BindingBuilder.bind(stockQueue).to(events).with("product.out_of_stock");
}

@RabbitListener(queues = "cart-service.stock-updates")
void onOutOfStock(Map<String, Object> event) { /* mark the sku as unavailable in carts */ }
```

Node.js (User Service / API Gateway), with `amqplib`:

```js
const ch = await (await amqp.connect(process.env.RABBITMQ_URL)).createChannel()
await ch.assertExchange('ecommerce.events', 'topic', { durable: true })
const { queue } = await ch.assertQueue('gateway.cache-invalidation', { durable: true })
await ch.bindQueue(queue, 'ecommerce.events', 'product.*')
ch.consume(queue, (msg) => { const event = JSON.parse(msg.content); /* ... */ ch.ack(msg) })
```

## Queues the Product Service owns

| Queue | Bound to | Purpose |
| --- | --- | --- |
| `product-service.search-index` | all five product events | Keeps Elasticsearch in step with PostgreSQL |
| `product-service.search-index.dead` | `ecommerce.events.dead` | Messages that failed twice, kept for inspection |

## Queues the User Service owns

| Queue | Bound to | Purpose |
| --- | --- | --- |
| `user-service.order-notifications` | `order.*` | One notification for the customer per order event |
| `user-service.order-notifications.dead` | `ecommerce.events.dead` | Messages that failed twice, kept for inspection |
