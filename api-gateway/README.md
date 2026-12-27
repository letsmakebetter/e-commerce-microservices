# API Gateway

Single entry point of the Group 4 e-commerce platform. Built with TypeScript, Node.js and Express.
The frontend only talks to the gateway; the gateway routes each request to the right service.

- Owner: Alim Özgür Öztürk (`alim-ozgur-ozturk` branch)
- Port: `4000`

## Routes

| Gateway path | Service | Path at the service |
| --- | --- | --- |
| `/api/v1/auth/*` | User Service (`USERS_SERVICE_URL`) | `/auth/*` |
| `/api/v1/users/*` | User Service | `/users/*` |
| `/api/v1/products*`, `/api/v1/categories`, `/api/v1/departments`, `/api/v1/brands`, `/api/v1/deals`, `/api/v1/search*`, `/api/v1/index*` | Product Service (`PRODUCTS_SERVICE_URL`) | unchanged |
| `/api/v1/cart*` | Cart Service (`CART_SERVICE_URL`) | `/cart*` |
| `/api/v1/orders*` | Order Service (`ORDERS_SERVICE_URL`) | `/orders*` |
| `/health`, `/ready` | the gateway itself | |
| `/metrics` | the gateway: Prometheus metrics | |
| `/health/services` | the gateway: `/health` of every service | |

## What the gateway does for every request

- **Request id:** keeps the caller's `X-Request-Id` or creates one, sends it to the service and returns it.
- **Authentication:** verifies the `Authorization: Bearer <token>` JWT issued by the User Service
  (HS256, same `JWT_SECRET_KEY`). The user id is passed to services in the `X-User-Id` header; a value
  sent by the client is removed.
  - Need a token: `/api/v1/orders*`.
  - Need the token of an administrator (`role: admin`, otherwise `403`): `POST/PUT/PATCH/DELETE /api/v1/products*`
    and `/api/v1/index*`.
  - The cart is protected when `CART_REQUIRES_AUTH=true`.
- **Ownership:** the Cart and Order Services trust the customer id they receive, so the gateway checks it.
  - A cart named `user-<id>` can only be used by that user (`401` / `403` for anyone else). Guest carts have a
    random id and need no account. Listing every cart is not available through the gateway.
  - Orders are always placed and listed as `user-<id>` of the token, whatever `customerId` the client sends.
    Somebody else's order answers `404`.
- **Rate limiting:** `RATE_LIMIT_PER_MINUTE` requests per minute per client IP (`429 TOO_MANY_REQUESTS`). With
  `TRUST_PROXY=true` the address comes from `X-Forwarded-For`; only use it when clients reach the gateway through
  a proxy that sets this header.
- **Logging:** one JSON line per request in the team format (`docs/api-contracts/log-format.md`). Health and
  metrics calls are logged at `debug` (`LOG_LEVEL=debug`).
- **Metrics:** `http_requests_total` and `http_request_duration_seconds` with the same labels as the other services.
- **Service discovery:** with `CONSUL_URL` the gateway registers itself as `api-gateway` and finds a healthy
  instance of each service in Consul (cached for 15 seconds). The `*_SERVICE_URL` addresses are used without
  Consul, or when it knows no healthy instance.
- **CORS:** answered by the gateway only (`CORS_ORIGINS`).
- **Errors:** in the shared format (`docs/api-contracts/error-format.md`). A service that is down gives
  `503 SERVICE_UNAVAILABLE`, a service that does not answer in time gives `502 BAD_GATEWAY`.

## Configuration

Copy `.env.example` to `.env` or set the variables in the environment.

| Variable | Default |
| --- | --- |
| `PORT` | `4000` |
| `CORS_ORIGINS` | `http://localhost:3000` |
| `USERS_SERVICE_URL` | `http://localhost:9090` |
| `PRODUCTS_SERVICE_URL` | `http://localhost:8000` |
| `CART_SERVICE_URL` | `http://localhost:8080` |
| `ORDERS_SERVICE_URL` | `http://localhost:8082` |
| `PROXY_TIMEOUT_MS` | `10000` |
| `JWT_SECRET_KEY` | `development-only-change-me` |
| `CART_REQUIRES_AUTH` | `false` |
| `RATE_LIMIT_PER_MINUTE` | `120` |
| `TRUST_PROXY` | `false` |
| `CONSUL_URL` | empty (off) |
| `SERVICE_ADDRESS` / `SERVICE_PORT` | `localhost` / `PORT` (address registered in Consul) |
| `LOG_LEVEL` | `info` |

## Run locally

```bash
npm install
npm run dev
```

Check that it is up: `curl http://localhost:4000/health`

## Tests and build

```bash
npm test
npm run build
npm start
```

The tests start small fake services, so no other service has to run.

## Docker

```bash
docker build -t api-gateway:latest .
docker run -p 4000:4000 -e PRODUCTS_SERVICE_URL=http://host.docker.internal:8000 api-gateway:latest
```
