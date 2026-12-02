# What has to be installed to run the whole platform

Checked against the course brief (SFWE415 Term Project) and against what is
actually in the repository's branches on 2 December 2026.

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
| RabbitMQ | `rabbitmq:3-management` | Message broker (async tasks) |
| Prometheus + Grafana | `prom/prometheus`, `grafana/grafana` | Monitoring |

Kibana and Logstash are only needed if the team picks ELK over Prometheus for
the monitoring requirement. Kubernetes is optional in the brief; skip it.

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

The install list above covers the brief. These items are not blocked by
tooling, they are simply not assigned yet:

- **API Gateway** - component 4 of the brief (TypeScript, Express or NestJS;
  routing, authentication, logging, rate limiting). `api-gateway/` is still an
  empty folder and nobody owns it.
- **Order Service** - the brief defines Order Service in Java with **MySQL** and
  a Stripe integration. The branch currently holds a Cart service with Redis.
  Same language, different data store and scope.
- **User Service** - the brief defines it in **Node.js with Express and
  MongoDB**. The branch currently holds Python, FastAPI and PostgreSQL.
- **Frontend** - `store-ui/` is still empty.
- **Message broker, service discovery, CI/CD, centralised logging** - all four
  are in the brief's "Additional Requirements" (only Kubernetes is optional) and
  none is assigned.
- **Gradle wrapper** - the Java service has `build.gradle` but no `gradlew`, so
  everyone has to install Gradle by hand. Running `gradle wrapper` once and
  committing it removes that from this list.

## 7. First run, start to finish

```bash
git clone https://github.com/letsmakebetter/e-commerce-microservices
cd e-commerce-microservices
```

```bash
docker compose -f infra/docker/docker-compose.products.yml up --build
```

```bash
curl -X POST http://localhost:8000/api/v1/index/reindex
```

Then open <http://localhost:8000/docs> for the Product Service API.

The other services get their own compose files as they are finished; the plan
is to merge them into one file at the root once the team reviews `infra/`.
