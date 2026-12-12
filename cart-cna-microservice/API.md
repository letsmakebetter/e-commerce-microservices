# Shopping Cart API Contract

Status: draft for team review (Group 4).

- Base URL (local): `http://localhost:8080`
- All requests and responses use `application/json`.
- A cart belongs to one customer and is stored in Redis under the customer id.

## Data model

### Cart

| Field | Type | Notes |
| --- | --- | --- |
| `customerId` | string | Required. Customer id / e-mail from the User Profile service. |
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

### `GET /health`

```json
{ "status": "UP", "service": "cart" }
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

Lists all carts. Intended for testing only.

## Errors

| Status | When |
| --- | --- |
| `400 Bad Request` | `customerId` is missing or an item has `quantity` <= 0. |
| `500 Internal Server Error` | Redis is not reachable. |

Error body (Spring Boot default):

```json
{
  "timestamp": "2026-11-30T12:00:00.000+00:00",
  "path": "/cart",
  "status": 400,
  "error": "Bad Request",
  "message": "customerId is required"
}
```
