# Shared log format

Proposed by: Deniz Sismanyazici (Product Catalog + Search)
Status: **proposal, needs team review**

Goes with [`error-format.md`](error-format.md) and the centralised logging set-up
in [`../architecture/logging.md`](../architecture/logging.md).

## The rule

Every service writes its logs to **stdout**, **one JSON object per line**.
Nothing else is needed: no Loki client, no log files. Grafana Alloy reads the
container output from Docker and sends it to Loki.

A line that is not JSON is still collected and searchable as plain text. It
just cannot be filtered by field, and it does not show up in the request
charts.

## Request line

Each service writes one line per HTTP request it answers:

```json
{
  "time": "2026-12-19T18:51:07.132Z",
  "level": "info",
  "service": "product-service",
  "message": "request",
  "requestId": "demo-1",
  "method": "GET",
  "path": "/api/v1/products?limit=1",
  "status": 200,
  "durationMs": 17
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `time` | yes | ISO 8601, UTC, with a `Z` |
| `level` | yes | `debug`, `info`, `warn` or `error`, in lower case. Becomes a Loki label |
| `service` | yes | The service name, the same one `/health` returns |
| `message` | yes | Short text. `request` for request lines |
| `requestId` | yes | The `X-Request-Id` the service received or created |
| `method`, `path`, `status`, `durationMs` | request lines | `status` and `durationMs` are numbers, not strings |
| `userId` | if known | The `X-User-Id` the gateway forwards |
| `error` | on errors | Stack trace or error text. Logs only, never in the HTTP response |

Any other field can be added at the top level (for example `"products": 12`).

## Request id

The API Gateway keeps the caller's `X-Request-Id` or creates one, and sends it
to the service it calls. Every service keeps that id, returns it in the
`X-Request-Id` response header, and puts it in its log lines. Searching for
one id in Grafana then shows the whole path of that request.

## Health checks

`/health` and `/ready` are called every few seconds by Docker and the gateway.
Log them at `debug`, so they do not hide real traffic at the default `info`
level.

## Status per service

| Service | JSON lines | Request id in logs | Notes |
| --- | --- | --- | --- |
| Product Service (Python) | yes | yes | `app/core/log.py`, `app/core/request_id.py` |
| API Gateway (TypeScript) | yes | yes | `src/log.ts`, `src/middleware/logger.ts` |
| Cart Service (Java) | yes | yes | `logback.xml`, `RequestIdFilter.java` |
| Order Service (Java) | yes | yes | `logback-spring.xml`, request id in MDC |
| User Service (JavaScript) | yes | yes | `src/log.js`, `src/middleware/requestLogger.js` |
