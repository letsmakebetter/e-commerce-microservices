# Message broker and service discovery

Covers two of the brief's "Additional Requirements": a **message broker**
(RabbitMQ) and **service discovery** (Consul). Owner: Deniz Sismanyazici
(2103060009).

Event format for the other services: [`../api-contracts/events.md`](../api-contracts/events.md).

## 1. Message broker: RabbitMQ

### What it does

When a product changes, the Product Service sends an event such as
`product.stock_changed` to RabbitMQ. Any service can listen without the
Product Service knowing about it.

The first listener is the Product Service itself: it keeps the Elasticsearch
search index up to date. Before this, the index was only rebuilt when someone
called `POST /api/v1/index/reindex` (this was a known limitation).

```mermaid
flowchart LR
    C["Client<br/>POST /api/v1/products/{id}/stock"] --> PS["Product Service<br/>(Python)"]
    PS -- "1. commit" --> PG[("PostgreSQL")]
    PS -- "2. product.stock_changed" --> X{{"RabbitMQ<br/>exchange ecommerce.events"}}
    X --> Q1[["product-service.search-index"]]
    X -. "later" .-> Q2[["cart-service.stock-updates"]]
    Q1 --> SS["search listener<br/>reads PostgreSQL again"]
    SS --> ES[("Elasticsearch")]
    Q1 -. "failed twice" .-> DLQ[["...search-index.dead"]]
```

### Rules

- **Send after commit.** An event never describes a change that was rolled
  back, and a rejected request (409, 404) sends nothing.
- **The broker never breaks a request.** If RabbitMQ is down, the change still
  succeeds, a warning is logged, and `/health` shows `rabbitmq: down`. The
  search index can be rebuilt with the reindex endpoint.
- **Start-up does not wait.** The connection opens in the background and
  retries (1, 2, 4 ... up to 30 seconds), so containers can start in any
  order. After that, aio-pika reconnects by itself.
- **Small events, current state.** The event says *which* product changed. The
  search listener reads the product again from PostgreSQL and copies that. So
  a duplicate or a late event cannot put old data in the index; a late
  "updated" for a deleted product removes it.
- **Nothing is lost silently.** A message that fails is retried once. If it
  fails again, RabbitMQ moves it to `product-service.search-index.dead`, where
  it can be seen in the RabbitMQ UI.
- **One request, one id.** The event carries the HTTP request id, and the
  listener logs with it. In Grafana, the request id shows the HTTP request and
  the index update that followed.

### Why RabbitMQ and not Kafka

| | RabbitMQ | Kafka |
| --- | --- | --- |
| Fits | "tell whoever cares that X happened" | storing a long event history and replaying it |
| Run locally | one light container, web UI included | one container in KRaft mode, but a JVM with more memory, no UI |
| Routing | topic exchange: each service picks the keys it wants | consumers read whole topics |
| Retry / dead letter | built in | done by hand |

The platform needs notifications between a few services, not an event log, so
RabbitMQ is the simpler fit.

## 2. Service discovery: Consul

### What it does

On start-up the Product Service tells Consul: "I am `product-service`, at
`products:8000`". Consul then calls `GET /ready` every 10 seconds. Another
service asks Consul for the healthy instances of `product-service` instead of
having the address in its config.

```mermaid
sequenceDiagram
    participant PS as Product Service
    participant C as Consul
    participant GW as API Gateway

    PS->>C: PUT /v1/agent/service/register (name, address, port, check)
    loop every 10 s
        C->>PS: GET /ready
        PS-->>C: 200
    end
    GW->>C: GET /v1/health/service/product-service?passing=true
    C-->>GW: [ products:8000 ]
    GW->>PS: GET /api/v1/products
    Note over PS,C: on shutdown: PUT /v1/agent/service/deregister/{id}
```

- An instance whose `/ready` fails is left out of the answers at once, and is
  removed after one minute.
- With two Product Service containers, both register and the gateway can
  spread the traffic. Nothing has to be reconfigured.
- On shutdown the service deregisters first, so no new traffic arrives while
  it stops.
- Consul also answers DNS: `product-service.service.consul` on port 8600.

### Why Consul

- **Language neutral.** Registration and lookup are plain HTTP calls. Python,
  Node.js and Java services use it the same way. Eureka, the usual Spring
  choice, is Java-first.
- **Health checks built in.** Consul itself checks `/ready`, so a broken
  instance stops getting traffic without the gateway having to notice.
- **One container, with a UI** at <http://localhost:8500>.

Plain Docker DNS (calling `http://products:8000`) already works inside one
compose file. Consul adds what DNS does not: health-aware answers, several
instances, and one place to see what is running.

### Using it from the API Gateway

The gateway (TypeScript) can look up the target before proxying, with a short
cache so it does not ask on every request:

```ts
async function resolve(name: string): Promise<string> {
  const res = await fetch(`${process.env.CONSUL_URL}/v1/health/service/${name}?passing=true`)
  const healthy: any[] = await res.json()
  if (healthy.length === 0) throw new Error(`no healthy ${name}`)
  const { Service, Node } = healthy[Math.floor(Math.random() * healthy.length)]
  return `http://${Service.Address || Node.Address}:${Service.Port}`
}
```

From the command line:

```bash
docker compose -f infra/docker/docker-compose.products.yml exec products \
  python -m app.discovery product-service
# http://products:8000
```

## 3. Run it

```bash
docker compose -f infra/docker/docker-compose.products.yml up --build
curl -X POST http://localhost:8000/api/v1/index/reindex   # first time only
```

| UI | Address |
| --- | --- |
| RabbitMQ | <http://localhost:15672> (guest / guest): exchange `ecommerce.events`, queue `product-service.search-index` |
| Consul | <http://localhost:8500>: service `product-service`, check passing |
| Grafana (logging stack) | <http://localhost:3001>: search for the request id |

Demo for the report: change the stock, then search for it.

```bash
curl -X POST http://localhost:8000/api/v1/products/301671/stock \
  -H "Content-Type: application/json" -H "X-Request-Id: demo-stock-1" \
  -d '{"delta": -1}'
curl "http://localhost:8000/api/v1/search?q=<a word from its title>"   # new stock, no reindex
```

In Grafana, `demo-stock-1` shows the HTTP request, `event sent`, and
`search index updated`.

## 4. Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `RABBITMQ_URL` | empty (off) | Broker address. Empty switches events off |
| `EVENTS_EXCHANGE` | `ecommerce.events` | Exchange name |
| `SEARCH_SYNC` | `true` | Keep Elasticsearch in step from the events |
| `CONSUL_URL` | empty (off) | Consul address. Empty means no registration |
| `SERVICE_ADDRESS` | container hostname | Address Consul and others use to reach this instance |
| `SERVICE_PORT` | `8000` | Port registered in Consul |
| `SERVICE_ID` | `product-service-<hostname>` | Unique per instance |

## 5. Limits

- Consul runs in **dev mode**: one node, data in memory. After a Consul
  restart, services register again only when they restart. A real set-up
  would run three Consul servers.
- RabbitMQ uses the default `guest` user, reachable only on this machine. A
  real set-up would use a user per service.
- An event can be lost if the service crashes between the commit and the
  send. The "outbox" pattern (store the event in the same transaction, send it
  later) would close that gap; for search it is covered by reindexing.

## 6. How it was tested

Neither RabbitMQ nor Consul could be run in the environment where this was
built, so the tests use stand-ins. `tests/test_events.py` and
`tests/test_discovery.py` (36 tests) check:

- every write sends the right event, after commit, with the request id; a
  rejected write sends nothing; reads send nothing
- the exact message given to RabbitMQ (routing key, JSON body, persistent,
  correlation id); declared exchanges, queue arguments, bindings and the dead
  letter queue
- ack on success, one retry, then dead letter
- a write still succeeds and `/health` says `degraded` when RabbitMQ is down;
  start-up keeps retrying in the background
- the search listener indexes from PostgreSQL, removes deleted products, and a
  late event cannot bring a deleted product back
- the Consul registration body, register, deregister, retry while Consul is
  down, and lookup of healthy instances

The running service was also started with RabbitMQ unreachable and a stand-in
Consul HTTP server: it started, answered requests, registered, answered a
lookup, and deregistered on shutdown. **To check on a real machine:** run the
compose file once and confirm the queue in the RabbitMQ UI and the passing
check in the Consul UI.
