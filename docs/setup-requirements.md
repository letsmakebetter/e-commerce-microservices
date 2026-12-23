# What has to be installed to run the whole platform

Checked against the course brief (SFWE415 Term Project) and against what is
actually in the repository's branches on 19 December 2026.

The short version: **install five things on the machine, and run every
database in Docker.** Installing MongoDB, PostgreSQL, MySQL, Elasticsearch and
the rest natively is a day of work and they then fight over ports; as
containers they are one command and can be deleted afterwards.

## 1. Install on the machine

| Tool | Version | Why | macOS | Windows |
| --- | --- | --- | --- | --- |
| Docker Desktop | current | Runs every database and the services | `brew install --cask docker` | Download from docker.com, enable WSL 2 |
| Git | current | Already needed | preinstalled / `brew install git` | git-scm.com |
| Node.js | 20 LTS | User Service, API Gateway, React frontend | `brew install node@20` | nodejs.org (LTS) |
| Python | 3.12 | Product Service (branches pin 3.12) | `brew install python@3.12` | python.org, tick "Add to PATH" |
| Java JDK | 17 | Order Service (Spring Boot, `sourceCompatibility = 17`) | `brew install --cask temurin@17` | adoptium.net (Temurin 17) |

That is all. Nothing else is installed system-wide.

## 2. Runs in Docker - do NOT install these

The brief names these; every one of them has an official image:

| Service | Image | Used by |
| --- | --- | --- |
| MongoDB | `mongo:7` | User Service |
| PostgreSQL | `postgres:16` | Product Service |
| MySQL | `mysql:8` | Order Service |
| Elasticsearch | `docker.elastic.co/elasticsearch/elasticsearch:8.14.3` | Product search |
| Redis | `redis:7` | Cart, if the cart service stays |
| RabbitMQ | `rabbitmq:4.4.2-management` | Message broker (product events) |
| Consul | `hashicorp/consul:1.22.7` | Service discovery |
| Prometheus + blackbox exporter + Grafana | `prom/prometheus`, `prom/blackbox-exporter`, `grafana/grafana` | Monitoring (`infra/docker/docker-compose.observability.yml`) |
| Loki + Grafana Alloy | `grafana/loki`, `grafana/alloy` | Centralised logging (same file) |
| Swagger UI | `swaggerapi/swagger-ui` | All APIs on one page |

Kibana and Logstash are not needed: centralised logging uses Loki, see
[`architecture/logging.md`](architecture/logging.md). Kubernetes is optional in
the brief; skip it.

## 3. Per-service package installs

Run these inside each service folder after cloning. They need internet once,
then work offline.

```bash
# products-cna-microservice (Python)
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
```

```bash
# users-cna-microservice (currently Python + Pipenv)
pip install pipenv && pipenv sync --dev
```

```bash
# cart/order-cna-microservice (Java)
./gradlew build
```

```bash
# store-ui (React)
npm install
```

## 4. Accounts and keys

- **Stripe test key** for the Order Service payment step. Free, no card needed;
  Dashboard -> Developers -> API keys -> test mode. One key covers the team.
- Nothing else. No cloud account is required: the brief allows "deployed
  locally or on a cloud platform".

## 5. Machine requirements

Running everything at once means six or seven containers. Elasticsearch alone
asks for about 1 GB of heap.

- **RAM:** 8 GB works if Elasticsearch is capped with
  `ES_JAVA_OPTS=-Xms512m -Xmx512m` (the compose files already do this).
  16 GB is comfortable.
- **Disk:** roughly 15-20 GB for the images and volumes.
- **Internet:** the first `docker compose up --build` downloads about 3-4 GB.
  Do it once on a good connection; after that the images are cached.

While developing, start only what you need
(`docker compose up postgres elasticsearch products`) rather than the whole
stack.

## 6. Gaps between the repository and the brief

Done (details in `docs/architecture/`):

- **API Gateway** and **Frontend** - on Alim's branch.
- **One command for the whole platform** - `infra/docker/docker-compose.yml`
  ([`architecture/platform.md`](architecture/platform.md)).
- **CI/CD** - `.github/workflows/platform.yml` tests and builds every
  service, and starts the whole platform on pull requests to `main`.
- **Message broker and service discovery** - RabbitMQ and Consul
  ([`architecture/messaging-and-discovery.md`](architecture/messaging-and-discovery.md)).
- **Centralised logging** - Loki + Alloy + Grafana
  ([`architecture/logging.md`](architecture/logging.md)).
- **Monitoring** - Prometheus + Grafana
  ([`architecture/monitoring.md`](architecture/monitoring.md)).
- **API documentation** - Swagger UI with every service at
  <http://localhost:8081>.
- **Order Service** - Java, Spring Boot, MySQL, Stripe (test mode or
  simulated), in `order-cna-microservice/`. The API Gateway still needs a
  route for it (`docs/architecture/platform.md`).
- **Gradle wrapper** - now committed in the Cart Service.

Still open:

- **User Service** - the brief defines it in **Node.js with Express and
  MongoDB**. The branch holds Python, FastAPI and PostgreSQL / SQLite.
- **The other services in the shared tools** - only the Product Service sends
  events, registers in Consul, serves `/metrics` and writes the JSON log
  line. The others are still collected (health checks, plain logs) but should
  follow [`api-contracts/events.md`](api-contracts/events.md),
  [`api-contracts/log-format.md`](api-contracts/log-format.md) and
  [`architecture/monitoring.md`](architecture/monitoring.md).
- **Swagger in the Cart Service and the gateway** - their specs are written by
  hand in `docs/api-contracts/openapi/` for now.

## 7. First run, start to finish

```bash
git clone https://github.com/letsmakebetter/e-commerce-microservices
cd e-commerce-microservices
```

Everything (after the member branches are merged):

```bash
docker compose -f infra/docker/docker-compose.yml up --build
```

Then open <http://localhost:3000> (store), <http://localhost:8081> (API docs)
and <http://localhost:3001> (Grafana). The full list of addresses is in
[`architecture/platform.md`](architecture/platform.md).

Only the Product Service, with its data stores, RabbitMQ and Consul:

```bash
docker compose -f infra/docker/docker-compose.products.yml up --build
curl -X POST http://localhost:8000/api/v1/index/reindex
```
