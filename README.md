# E-Commerce Microservices Platform

Term project of SFWE415 Group 4: an online store built from small services behind one API gateway.

## Run everything

```bash
docker compose -f infra/docker/docker-compose.yml up --build
```

The first run takes 10-15 minutes. Then open the store at <https://localhost:3443>. The certificate is
self-signed, so the browser shows a warning once; <http://localhost:3000> works without it. Every other address is in
[`docs/architecture/platform.md`](docs/architecture/platform.md).

## Components

| Component | Folder | Technology | Owner |
| --- | --- | --- | --- |
| Web Interface | `store-ui/` | React, TypeScript, Material UI | Alim |
| API Gateway | `api-gateway/` | TypeScript, Express | Alim |
| Shopping Cart | `cart-cna-microservice/` | Java, Spring Boot, Redis | Alim |
| Product Catalog, stock and search | `products-cna-microservice/` | Python, FastAPI, PostgreSQL, Elasticsearch | Deniz |
| Orders and payment | `order-cna-microservice/` | Java, Spring Boot, MySQL, Stripe test mode | Deniz |
| Accounts, login, notifications | `users-cna-microservice/` | JavaScript, Express, MongoDB | Hüseyin Burak |
| Logging, messaging, discovery, monitoring, CI | `infra/`, `.github/workflows/` | Loki, RabbitMQ, Consul, Prometheus, Grafana | Deniz |

## Repository layout

```text
.
|-- api-gateway/
|-- cart-cna-microservice/
|-- docs/
|   |-- api-contracts/
|   `-- architecture/
|-- infra/
|   |-- docker/
|   |-- kubernetes/
|   `-- observability/
|-- order-cna-microservice/
|-- products-cna-microservice/
|-- search-cna-microservice/
|-- store-ui/
|   |-- public/
|   `-- src/
|-- users-cna-microservice/
`-- workflows/
```

## Collaboration rules

1. Work only in the branch assigned to you.
2. Do not commit `.env` files, credentials, generated build files, or local databases.
3. Open a pull request into `main` after the service is runnable and documented.
4. Put cross-service API contracts under `docs/api-contracts/` and infrastructure changes under `infra/`, after team review.

The team allocation follows the preliminary report and is subject to team-wide code review, integration, testing, documentation, and final-report work.
