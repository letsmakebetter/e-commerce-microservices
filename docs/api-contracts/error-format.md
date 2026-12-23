# Shared error format

Proposed by: Deniz Sismanyazici (Product Catalog + Search)
Status: **proposal, needs team review** (step 1 of the plan: agree the API
contract before the services grow apart)

Implemented today by the Product Service (FastAPI). The same shape is cheap to
produce in Express (`users`) and Spring Boot (`order`), so the API Gateway and
the React frontend can handle every error in one place.

## Envelope

Every non-2xx response has this body and nothing else:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "field": "price", "message": "price must be zero or greater" }
    ]
  },
  "requestId": "0f1c5b1e-6f1a-4a3a-9f0e-7c2a9a0f0a11"
}
```

- `error.code` - stable, machine readable, SCREAMING_SNAKE_CASE. The UI
  switches on this, never on `message`.
- `error.message` - one human readable sentence. Safe to show to a developer,
  not necessarily to a customer.
- `error.details` - optional. A list of field errors for validation failures,
  or an object with extra context for other errors.
- `requestId` - the value of the `X-Request-Id` response header. Every service
  accepts an incoming `X-Request-Id` and generates one when it is missing, so a
  single request can be followed across the gateway and the services.

## Codes

| HTTP | `error.code` | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | The request body or query string is invalid |
| 401 | `UNAUTHENTICATED` | Missing or invalid credentials (user service, gateway) |
| 403 | `FORBIDDEN` | Authenticated but not allowed |
| 404 | `NOT_FOUND` | The resource or the route does not exist |
| 409 | `CONFLICT` | The request clashes with current state (duplicate sku, not enough stock, duplicate e-mail) |
| 422 | `UNPROCESSABLE` | Syntactically valid but violates a business rule |
| 502 | `BAD_GATEWAY` | A downstream service answered with an error |
| 503 | `SERVICE_UNAVAILABLE` | A dependency (database, Elasticsearch, another service) is down |
| 500 | `INTERNAL_SERVER_ERROR` | Anything unplanned. The message is always generic |

A 500 never leaks a stack trace or a driver message to the client; the detail
goes to the service log next to the `requestId`.

## Success shapes

So the frontend can treat every service the same way:

- A single resource: `{ "data": { ... } }`
- A list: `{ "data": [ ... ], "pagination": { ... } }`
- `204 No Content` for a successful delete, with an empty body.

Pagination object:

```json
{ "page": 1, "limit": 20, "total": 42, "totalPages": 3,
  "hasNextPage": true, "hasPreviousPage": false }
```

Paging is always `page` + `limit`, one-based, with `limit` capped at 100.

## Health endpoints

Every service exposes `GET /health` and `GET /ready`:

```json
{
  "status": "ok",
  "service": "product-service",
  "version": "1.0.0",
  "uptimeSeconds": 120,
  "dependencies": { "postgresql": "up", "elasticsearch": "up" },
  "timestamp": "2026-11-25T10:00:00.000Z"
}
```

`status` is `ok` with HTTP 200 while every dependency is up, and `degraded`
with HTTP 503 otherwise. Docker health checks and the gateway use this.
