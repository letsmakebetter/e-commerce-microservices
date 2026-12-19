# Centralised logging

Covers the brief's "centralised logging" requirement. Owner: Deniz
Sismanyazici (2103060009).

## The idea

Each service only prints JSON lines to stdout. One small stack collects the
output of **every container on the machine** and shows it in Grafana:

```mermaid
flowchart LR
    subgraph Services["Platform containers (any compose file)"]
        GW["API Gateway"]
        PS["Product Service"]
        CS["Cart / Order Service"]
        US["User Service"]
    end

    D[("Docker<br/>container logs")]
    A["Grafana Alloy<br/>reads logs, adds labels"]
    L[("Loki<br/>stores logs")]
    G["Grafana<br/>dashboard + search"]

    GW -- stdout --> D
    PS -- stdout --> D
    CS -- stdout --> D
    US -- stdout --> D
    D -- Docker socket --> A
    A -- push --> L
    G -- LogQL --> L
```

- **Loki** stores the logs. It only indexes a few labels (`service`, `level`,
  `container`), not the whole text, so it is light enough for a laptop.
- **Grafana Alloy** finds the running containers through the Docker socket,
  reads their stdout and stderr, and sends them to Loki.
- **Grafana** shows a ready-made dashboard and lets you search.

## Why this design

- **No code in the services.** A service does not know Loki exists. If the
  logging stack is down, the services keep working; they only print.
- **Works before the platform compose file exists.** Alloy watches every
  container on the Docker host, so the members' own compose files are
  covered today, and the single compose file will be covered later without
  changes.
- **Loki rather than ELK.** Elasticsearch is already used for product search.
  A second ELK cluster for logs would need several GB of RAM more. Loki fits
  next to the platform on an 8 GB machine.
- **Alloy rather than Promtail.** Promtail is Grafana's older log collector
  and has reached end of life; Alloy replaces it.
- **The request id is not a label.** Every request has a different id, and a
  label with millions of values makes Loki slow. It stays in the line and is
  found with a text filter.

## Run it

The logging stack is part of the platform compose file, so
`docker compose -f infra/docker/docker-compose.yml up --build` starts it with
everything else. To run it next to a single service instead:

```bash
# 1. Start the observability stack (logs + metrics)
docker compose -f infra/docker/docker-compose.observability.yml up -d

# 2. Start any service, for example the Product Service
docker compose -f infra/docker/docker-compose.products.yml up --build

# 3. Make a request with a known id
curl -H "X-Request-Id: demo-1" "http://localhost:8000/api/v1/products?limit=1"
```

Open <http://localhost:3001> and pick the **Platform logs** dashboard (the
home dashboard is **Platform overview**, with the metrics, see
[`monitoring.md`](monitoring.md)):

- requests per minute, 5xx errors per minute and average response time, per
  service
- all logs, with a **Request id** box at the top: type `demo-1` to see that one
  request in every service it touched
- error logs only

Stop it with `docker compose -f infra/docker/docker-compose.observability.yml down`
(add `-v` to also delete the stored logs). Logs are kept for 7 days.

## Example queries

In Grafana, **Explore**, data source **Loki**:

| What | LogQL |
| --- | --- |
| All logs of one service | `{service="products"}` |
| Only errors | `{level="error"}` |
| One request everywhere | `{service=~".+"} \|= "demo-1"` |
| Slow requests | `{service=~".+"} \| json \| durationMs > 500` |
| 404s of the Product Service | `{service="products"} \| json \| status = 404` |
| Requests per minute | `sum by (service) (count_over_time({service=~".+"} \| json \| status != "" [1m]))` |

## Labels

| Label | Comes from | Example |
| --- | --- | --- |
| `service` | compose service name, or the container name if there is none | `products` |
| `container` | Docker container name | `ecommerce-products` |
| `compose_project` | compose project name | `ecommerce-products` |
| `level` | the `level` field of a JSON line | `info` |

The containers of the observability stack itself (`loki`, `alloy`,
`prometheus`, `blackbox`, `grafana`) are left out.

## Files

| File | Purpose |
| --- | --- |
| `infra/docker/docker-compose.observability.yml` | Loki, Alloy, Prometheus, blackbox exporter and Grafana |
| `infra/observability/loki/config.yaml` | Loki storage and 7-day retention |
| `infra/observability/alloy/config.alloy` | Which containers to read and which labels to add |
| `infra/observability/grafana/provisioning/` | Adds the Loki and Prometheus data sources and the dashboards on start up |
| `infra/observability/grafana/dashboards/platform-logs.json` | The logs dashboard |
| `docs/api-contracts/log-format.md` | The JSON line every service should print |

## Limits

- Local demo set-up: no login on Grafana and no authentication on Loki. The
  ports are bound to `127.0.0.1` so only the same machine can reach them.
- One Loki process on local disk. A real deployment would use object storage
  and more than one instance.
- Plain-text lines (for example the current Java service) are collected and
  searchable, but are not part of the request charts until the service prints
  JSON.

## How it was tested

- Product Service: `tests/test_logging.py` (request lines, request id,
  health checks at debug, crash logged with the stack trace but not shown to
  the client, JSON formatter).
- Stack: Loki 3.7.11 and Alloy 1.23.0 were run against real Docker
  containers printing Product Service lines, gateway lines and plain Java
  lines. Checked: the labels above, the logging stack being left out, the
  request id search finding the same request in two services, and every query
  of the dashboard returning data. The filter that leaves out the
  observability containers was checked again after the move to service names.
