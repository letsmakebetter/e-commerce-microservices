# Monitoring

Covers the brief's monitoring requirement (Prometheus + Grafana). Owner: Deniz
Sismanyazici (2103060009). Logs are in [`logging.md`](logging.md); both share
one Grafana.

## The idea

Three kinds of numbers, from three places:

```mermaid
flowchart LR
    subgraph Platform
        PS["Product Service<br/>GET /metrics"]
        US["User Service"]
        CS["Cart Service"]
        GW["API Gateway"]
        UI["Store UI"]
        RQ["RabbitMQ<br/>:15692"]
    end

    C["Consul"]
    BB["Blackbox exporter<br/>calls /health"]
    P[("Prometheus")]
    G["Grafana<br/>Platform overview"]

    PS -- "registers, tag metrics" --> C
    C -- "who to scrape" --> P
    P -- "scrape /metrics" --> PS
    P --> BB
    BB -- "GET /health or /ready" --> US & CS & GW & UI & PS
    P -- "queue sizes" --> RQ
    G --> P
```

1. **Service metrics.** The Product Service serves `GET /metrics`. Prometheus
   does not have its address in a file: it asks **Consul** for every service
   registered with the tag `metrics`. Start a second instance and it is
   scraped as soon as it registers.
2. **Health checks from outside.** The blackbox exporter calls each service's
   health endpoint every 15 seconds. So **every** service has "up or down"
   and a response time, even the ones that have no `/metrics` yet, without
   changing their code.
3. **RabbitMQ.** Its built-in Prometheus plugin gives the number of messages
   waiting in each queue, including the `.dead` ones.

## What the Product Service measures

| Metric | Type | Labels | Meaning |
| --- | --- | --- | --- |
| `http_requests_total` | counter | `method`, `route`, `status` | Requests answered |
| `http_request_duration_seconds` | histogram | `method`, `route` | Time to answer |
| `product_events_total` | counter | `type`, `result` | Events sent to RabbitMQ: `sent`, `failed`, `not_connected` |
| `search_sync_total` | counter | `result` | Search index updates from events: `indexed`, `removed`, `failed` |
| `stock_reservations_rejected_total` | counter | | Reservations refused because there were not enough units |

`route` is the route template (`/api/v1/products/{product_id}`), never the real
path. With the real path every product id would become its own time series
and Prometheus would slow down. Unknown paths all share `route="unmatched"`.

## The dashboard

Grafana <http://localhost:3001>, home dashboard **Platform overview**:

- **Is each service up?** green/red per service, from the health checks
- health check response time per service
- requests per second by status, and the busiest routes
- 95th percentile response time per route
- product events per minute (and whether they reached RabbitMQ)
- search index updates from events
- messages waiting in RabbitMQ, per queue
- refused stock reservations

The **Platform logs** dashboard is linked at the top, keeping the same time
range: a spike on one dashboard can be looked up on the other.

## Alerts

Defined in `infra/observability/prometheus/alerts.yml`, visible at
<http://localhost:9092/alerts>. There is no Alertmanager in this local set-up,
so nothing is sent; Prometheus only shows which alerts are firing.

| Alert | Fires when |
| --- | --- |
| `ServiceDown` | a health check fails for 1 minute |
| `HighErrorRate` | more than 5% of a service's requests are 5xx for 5 minutes |
| `SlowRequests` | the 95th percentile is above 1 second for 5 minutes |
| `EventsNotSent` | product events could not be sent in the last 5 minutes |
| `DeadLetters` | a `.dead` queue has messages |

## Run it

Part of the platform: `docker compose -f infra/docker/docker-compose.yml up --build`.
Next to a single service:

```bash
docker compose -f infra/docker/docker-compose.products.yml up --build -d
docker compose -f infra/docker/docker-compose.observability.yml up -d
```

All compose files use the same Docker network (`ecommerce`), so Prometheus can
reach the services whichever file started them. Services that are not running
just show as DOWN.

Useful queries in Grafana **Explore**, data source **Prometheus**:

| What | PromQL |
| --- | --- |
| Is everything up? | `probe_success{job="health"}` |
| Requests per second | `sum by (status) (rate(http_requests_total[1m]))` |
| 404s per route | `sum by (route) (rate(http_requests_total{status="404"}[5m]))` |
| Slowest routes (p95) | `histogram_quantile(0.95, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))` |

## For the other services

To get the same charts, a service only has to serve `/metrics` and register in
Consul with the tag `metrics`:

- **Spring Boot (Cart):** add `io.micrometer:micrometer-registry-prometheus`
  and expose `management.endpoints.web.exposure.include=health,prometheus`;
  register with `Meta.metrics_path = /actuator/prometheus`.
- **FastAPI (User):** the same `prometheus-client` code as
  `products-cna-microservice/app/core/metrics.py`.
- **Express (Gateway):** `prom-client` with `collectDefaultMetrics()` and an
  `http_request_duration_seconds` histogram.

## Limits

- One Prometheus with 7 days of data on local disk.
- No Alertmanager: alerts are visible, not sent.
- The Product and Order Services have their own metrics (same names and
  labels, so the panels show both). The others are covered by the health
  checks until they add `/metrics`.

## How it was tested

- `tests/test_metrics.py` (9 tests): the metrics endpoint, counting by route
  template, unknown paths sharing one label, `/metrics` itself not counted,
  refused reservations, unsent events, search updates, and the Consul tag.
- Prometheus 3.17.0 and blackbox exporter 0.30.0 were run against the real
  Product Service with traffic. Every panel query of the dashboard and all five
  alert rules were evaluated without errors, and `ServiceDown` went to
  pending for a service that was down. `promtool` checks the real config.
- Not tested here: the Consul-based discovery and the RabbitMQ metrics, because
  neither Consul nor RabbitMQ could run in that environment. The platform CI
  job checks the Consul part on GitHub.
