# Shopping Cart Microservice

Cart service of the Group 4 e-commerce project. Built with Java 17, Spring Boot (WebFlux) and Redis.

- Owner: Alim Özgür Öztürk (`alim-ozgur-ozturk` branch)
- API contract: [API.md](API.md)

## Prerequisites

- Java 17
- Gradle 7.x
- Redis 6+ (for example `docker run -d --name redis -p 6379:6379 redis:7-alpine`)

## Configuration

| Variable | Default |
| --- | --- |
| `PORT` | `8080` |
| `SPRING_REDIS_HOST` | `localhost` |
| `SPRING_REDIS_PORT` | `6379` |
| `SPRING_REDIS_PASSWORD` | empty |

## Run locally

```bash
gradle bootRun
```

Check that the service is up: `curl http://localhost:8080/health`
