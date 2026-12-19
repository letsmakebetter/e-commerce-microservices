# Running the whole platform

Covers the brief's "one command starts the system" and CI/CD requirements.
Written by Deniz Sismanyazici (2103060009). Nothing in a service folder was
changed for this: only `infra/`, `docs/` and `.github/workflows/`.

## One command

```bash
docker compose -f infra/docker/docker-compose.yml up --build
```

The first run builds five images and downloads the rest (about 3-4 GB, 10-15
minutes). After that it starts in about a minute. Stop with
`docker compose -f infra/docker/docker-compose.yml down` (add `-v` to delete
the data too).

This needs every service folder on the same branch, so it works on `main`
after the member branches are merged (or on a branch that merges all three).

## What runs

| Container | What | Language / image | Owner | On this machine |
| --- | --- | --- | --- | --- |
| `store-ui` | Shop front end | React, TypeScript | Alim | <http://localhost:3000> |
| `api-gateway` | Single entry point | TypeScript, Express | Alim | <http://localhost:4000> |
| `products` | Catalog, stock, search | Python, FastAPI | Deniz | <http://localhost:8000/docs> |
| `users` | Accounts, login, JWT | Python, FastAPI | Hüseyin | <http://localhost:9090/docs> |
| `cart` | Shopping cart | Java, Spring Boot | Alim | <http://localhost:8080/health> |
| `order` | Orders and payment | Java, Spring Boot | Deniz | <http://localhost:8082/docs> |
| `products-db` | Product Service data | PostgreSQL 16 | | inside Docker only |
| `products-search` | Search index | Elasticsearch 8 | | inside Docker only |
| `users-db` | User Service data | PostgreSQL 16 | | inside Docker only |
| `order-db` | Order Service data | MySQL 8.4 | | inside Docker only |
| `cart-redis` | Cart data | Redis 7 | | inside Docker only |
| `rabbitmq` | Message broker | RabbitMQ 4 | | <http://localhost:15672> (guest / guest) |
| `consul` | Service discovery | Consul | | <http://localhost:8500> |
| `api-docs` | Every API on one page | Swagger UI | | <http://localhost:8081> |
| `grafana` | Dashboards: metrics and logs | Grafana | | <http://localhost:3001> |
| `prometheus` | Metrics, alerts | Prometheus | | <http://localhost:9092> |
| `loki`, `alloy`, `blackbox` | Logs, log collector, health checks | Grafana / Prometheus tools | | |
| `products-reindex` | Fills the search index once, then exits | curl | | |

**Database per service.** Each service has its own data store and nothing
reads another service's: the Product and User Services each have their own
PostgreSQL container, not two databases in one server.

**Start-up order.** Docker Compose starts the data stores first and waits
for their health checks. RabbitMQ and Consul are not waited for: the Product
Service connects to them in the background (see
[`messaging-and-discovery.md`](messaging-and-discovery.md)).

**One network.** Every compose file of the project uses the network
`ecommerce`, so a container started from `docker-compose.products.yml` and the
observability stack can still reach each other.

**Shared secret.** The User Service signs JWTs and the gateway checks them, so
both get the same `JWT_SECRET_KEY`. For anything beyond a local demo, set it:
`JWT_SECRET_KEY=... docker compose -f infra/docker/docker-compose.yml up`.

## Checking that it works

```bash
curl http://localhost:4000/health/services   # every service: up
curl "http://localhost:4000/api/v1/products?limit=2"
```

Then open the store at <http://localhost:3000> and Grafana at
<http://localhost:3001>.

## API docs page

<http://localhost:8081> shows every API on one Swagger page (pick the service
at the top):

| Service | Where the spec comes from |
| --- | --- |
| Product Service | live, `http://localhost:8000/openapi.json` (FastAPI) |
| User Service | live, `http://localhost:9090/openapi.json` (FastAPI) |
| Order Service | live, `http://localhost:8082/v3/api-docs` (springdoc) |
| Cart Service | `docs/api-contracts/openapi/cart-service.yaml`, written from `cart-cna-microservice/API.md` |
| API Gateway | `docs/api-contracts/openapi/api-gateway.yaml`, written from the gateway's README and routes |

The two written files have to be updated by hand when those APIs change. If
the Cart Service adds `springdoc-openapi`, its file can be replaced by the
live `/v3/api-docs`.

## CI

`.github/workflows/platform.yml` runs on every push and pull request.
`products-service.yml` (Product Service tests) stays as it is.

| Job | What it checks |
| --- | --- |
| Configuration files are valid | All compose files, Prometheus config and alerts, Alloy, Loki, blackbox, Grafana dashboards, OpenAPI files |
| API Gateway tests | `npm ci`, `typecheck`, `npm test`, `build` |
| Store UI tests and build | `npm test`, `npm run build` |
| User Service tests | `pipenv sync --dev`, `pytest` |
| Cart Service tests | `./gradlew test` with a real Redis |
| Order Service tests | `mvn test` (17 tests, in-memory database) |
| Docker image (x5) | Each Dockerfile builds |
| Whole platform starts and answers | Pull requests to `main` and manual runs: starts everything, waits for `/health/services`, calls each service through the gateway (products, register a user, save a cart, store page), checks the Product Service is in Consul and scraped by Prometheus, then stops |

A service folder that is still empty on a branch is skipped, so the workflow
passes on the member branches too. The test commands were run on a merged
copy of the three branches: gateway 19 tests, store UI 1, User Service 2 pass.
The Cart Service could not be built there (no access to the Gradle download),
so its job will run for the first time on GitHub.

## Notes for the team

Found while setting this up. Nothing was changed in your folders:

- **store-ui:** 5 packages in `package-lock.json` resolve to
  `registry.npmmirror.com` instead of `registry.npmjs.org`. It works, but
  `npm ci` breaks on networks that block that mirror. Running
  `npm install --registry=https://registry.npmjs.org/` once and committing the
  lockfile fixes it.
- **User Service:** has `/health` but no `/ready`, so readiness cannot check
  the database. The compose file gives it PostgreSQL instead of the SQLite
  default, so users survive a restart.
- **Cart, User, Gateway:** not registered in Consul yet, no `/metrics`, and
  Cart / User do not write JSON logs. They still show in Grafana through the
  health checks and the plain log lines. How to add each:
  [`monitoring.md`](monitoring.md), [`messaging-and-discovery.md`](messaging-and-discovery.md),
  [`../api-contracts/log-format.md`](../api-contracts/log-format.md).
- **API Gateway, for the Order Service:** the gateway has no route for
  orders yet. Two small additions in `api-gateway/src` would do it: an `orders`
  target in `config.ts` (`ORDERS_SERVICE_URL`, default `http://localhost:8082`)
  and a route in `routes/proxy.ts`:
  `{ service: 'orders', prefixes: ['/api/v1/orders'], pathRewrite: { '^/api/v1/orders': '/orders' } }`.
  In the compose file the gateway would then get `ORDERS_SERVICE_URL: http://order:8082`.
- **Still missing from the brief:** the User Service in Node.js with MongoDB.
