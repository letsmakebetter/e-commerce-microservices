# Shopping Cart Microservice

Cart service of the Group 4 e-commerce project. Built with Java 17, Spring Boot (WebFlux) and Redis.

- Owner: Alim Özgür Öztürk (`alim-ozgur-ozturk` branch)
- API contract: [API.md](API.md)

## Prerequisites

- Java 17
- No Gradle installation needed: the Gradle wrapper (`gradlew`, Gradle 7.6.1) is included.
- Redis 6+ (for example `docker run -d --name redis -p 6379:6379 redis:7-alpine`)

## Configuration

| Variable | Default |
| --- | --- |
| `PORT` | `8080` |
| `SPRING_REDIS_HOST` | `localhost` |
| `SPRING_REDIS_PORT` | `6379` |
| `SPRING_REDIS_PASSWORD` | empty |
| `CONSUL_URL` | empty (service discovery off) |
| `SERVICE_ADDRESS` / `SERVICE_PORT` | `localhost` / `PORT` (address registered in Consul) |

## Run locally

```bash
./gradlew bootRun        # Windows: gradlew.bat bootRun
```

Check that the service is up: `curl http://localhost:8080/health`

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health`, `/ready` | Health check (`/ready` also checks Redis) |
| GET | `/cart/{customerId}` | Get the cart of a customer |
| POST | `/cart` | Create or replace a cart |
| DELETE | `/cart/{customerId}` | Clear the cart of a customer |
| GET | `/cart` | List all carts (testing only) |
| GET | `/actuator/prometheus` | Prometheus metrics |

Details and JSON examples: [API.md](API.md)

## Shared platform pieces

- **Logs:** one JSON line per request on stdout in the team format, with `requestId`.
- **Metrics:** the same metric names as the other services, so the shared Grafana panels show the cart too.
- **Consul:** registers as `cart-service` with a `/ready` check and the `metrics` tag; retries while Consul is down.

## Tests

`CartApiTest` and `ConsulRegistrationTest` need no other service. `CartRedisOperationsTest` stores carts in Redis,
so start Redis first.

```bash
./gradlew test        # Windows: gradlew.bat test
```

## Docker

```bash
docker build -t cart:latest .
docker run -p 8080:8080 -e SPRING_REDIS_HOST=host.docker.internal cart:latest
```
