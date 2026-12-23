# Shopping Cart API Contract

Status: draft for team review (Group 4).

- Base URL (local): `http://localhost:8080`
- All requests and responses use `application/json`.
- A cart belongs to one customer and is stored in Redis under the customer id.

## Data model

### Cart

| Field | Type | Notes |
| --- | --- | --- |
| `customerId` | string | Required. The store uses `user-<id>` for an account and `guest-<random>` for a guest. |
| `items` | CartItem[] | Items in the cart. |
| `total` | number | Calculated by the service. A value sent by the client is ignored. |
| `currency` | string | For example `USD`. |

### CartItem

| Field | Type | Notes |
| --- | --- | --- |
| `productId` | string | Product id from the Product Catalog service. |
| `sku` | string | Variant SKU. |
| `title` | string | Product title shown in the cart. |
| `quantity` | integer | Must be greater than 0. |
| `price` | number | Unit price. |
| `currency` | string | For example `USD`. |

## Endpoints

### `GET /health`, `GET /ready`

`/health` answers while the service runs. `/ready` also checks Redis and answers `503` with `"status": "degraded"` when Redis is down.

```json
{
  "status": "ok",
  "service": "cart-service",
  "version": "1.0.0",
  "uptimeSeconds": 120,
  "dependencies": { "redis": "up" },
  "timestamp": "2026-12-16T10:00:00Z"
}
```

### `GET /cart/{customerId}`

Returns the cart of the customer. Returns `200` with an empty body when the customer has no cart yet.

```json
{
  "customerId": "john@example.com",
  "items": [
    { "productId": "product-1", "sku": "SHOE-RUN-42", "title": "Running Shoes", "quantity": 2, "price": 59.99, "currency": "USD" }
  ],
  "total": 119.98,
  "currency": "USD"
}
```

### `POST /cart`

Creates or replaces the cart of the customer in the request body and returns the saved cart with the calculated `total`.

Request:

```json
{
  "customerId": "john@example.com",
  "items": [
    { "productId": "product-1", "sku": "SHOE-RUN-42", "title": "Running Shoes", "quantity": 2, "price": 59.99, "currency": "USD" }
  ],
  "currency": "USD"
}
```

Response `200`: the saved cart (same shape as `GET /cart/{customerId}`).

### `DELETE /cart/{customerId}`

Deletes the cart of the customer (for example after checkout). Returns `204 No Content`.

### `GET /cart`

Lists all carts. Intended for testing only; the API Gateway does not let it through.

### `GET /actuator/prometheus`

Prometheus metrics: `http_requests_total` and `http_request_duration_seconds` by route template.

## Errors

Errors use the team's shared format (`docs/api-contracts/error-format.md`). The `X-Request-Id` header sent by the API Gateway is kept and returned.

| Status | `error.code` | When |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | `customerId` is missing, an item has `quantity` <= 0, or the JSON is invalid. |
| `503` | `SERVICE_UNAVAILABLE` | Redis is not reachable. |
| `500` | `INTERNAL_SERVER_ERROR` | Anything unexpected. |

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "customerId is required"
  },
  "requestId": "0f1c5b1e-6f1a-4a3a-9f0e-7c2a9a0f0a11"
}
```
