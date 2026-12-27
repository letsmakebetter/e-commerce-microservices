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
| `store-ui` | Shop front end | React, TypeScript | Alim | <https://localhost:3443>, <http://localhost:3000> |
| `api-gateway` | Single entry point | TypeScript, Express | Alim | <http://localhost:4000> |
| `products` | Catalog, stock, search | Python, FastAPI | Deniz | <http://localhost:8000/docs> |
| `users` | Accounts, login, JWT, notifications | JavaScript, Express | Hüseyin | <http://localhost:9090/docs> |
| `cart` | Shopping cart | Java, Spring Boot | Alim | <http://localhost:8080/health> |
| `order` | Orders and payment | Java, Spring Boot | Deniz | <http://localhost:8082/docs> |
| `products-db` | Product Service data | PostgreSQL 16 | | inside Docker only |
| `products-search` | Search index | Elasticsearch 8 | | inside Docker only |
| `users-db` | User Service data | MongoDB 7 | | inside Docker only |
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
reads another service's.

**Start-up order.** Docker Compose starts the data stores first and waits
for their health checks. RabbitMQ and Consul are not waited for: the services
connect to them in the background (see
[`messaging-and-discovery.md`](messaging-and-discovery.md)).

**One network.** Every compose file of the project uses the network
`ecommerce`, so a container started from `docker-compose.products.yml` and the
observability stack can still reach each other.

**Shared secret.** The User Service signs JWTs and the gateway checks them, so
both get the same `JWT_SECRET_KEY`. For anything beyond a local demo, set it:
`JWT_SECRET_KEY=... docker compose -f infra/docker/docker-compose.yml up`.

**HTTPS.** nginx in `store-ui` serves the store and `/api` on
<https://localhost:3443>, so passwords and tokens are encrypted on the way to
the platform. The certificate is self-signed and the browser warns once. This
is the only port other computers can reach; every other port is open on this
machine only. Between the containers the traffic is plain HTTP.

**Administrator.** `admin@example.com` / `local-dev-admin` may change the
catalog. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first start for
anything beyond a local demo.

## Checking that it works

```bash
curl http://localhost:4000/health/services   # every service: up
curl "http://localhost:4000/api/v1/products?limit=2"
```

Then open the store at <https://localhost:3443> and Grafana at
<http://localhost:3001>.

## API docs page

<http://localhost:8081> shows every API on one Swagger page (pick the service
at the top):

| Service | Where the spec comes from |
| --- | --- |
| Product Service | live, `http://localhost:8000/openapi.json` (FastAPI) |
| User Service | live, `http://localhost:9090/openapi.json` (`users-cna-microservice/src/openapi.json`) |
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
| User Service tests | `npm test` with a real MongoDB |
| Cart Service tests | `./gradlew test` with a real Redis |
| Order Service tests | `mvn test` (20 tests, in-memory database) |
| Docker image (x5) | Each Dockerfile builds |
| Whole platform starts and answers | Pull requests to `main` and manual runs: starts everything, waits for `/health/services`, calls each service through the gateway, buys and cancels as a signed-in user, shops in a real browser (`store-ui/e2e/shop.mjs`), checks every service is in Consul and scraped by Prometheus, then stops |

A service folder that is still empty on a branch is skipped, so the workflow
passes on the member branches too.

## Notes for the team

Solved on 23 December 2026 (Alim): the store's lockfile only uses `registry.npmjs.org`; the cart and the gateway
register in Consul, serve metrics and write JSON logs; the gateway has `/api/v1/orders` and finds the services
through Consul; the store has accounts, checkout and an order list.

Solved on 27 December 2026 (Alim): the User Service is written in Node.js with Express and MongoDB. Accounts of the
old PostgreSQL database are not moved, so everybody registers again. The old volume `ecommerce_users-db-data` is not
used any more. Orders have invoices, order events become notifications, the deal price is charged, only an
administrator can change the catalog, and the store runs over HTTPS.
