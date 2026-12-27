# User Service

Accounts, login, profiles and order notifications of the Group 4 e-commerce platform.
JavaScript (Node.js 20), Express, JWT, MongoDB.

- Owner: Hüseyin Burak Kaşıkçı
- Port: `9090`

## API

The gateway forwards `/api/v1/auth/*` and `/api/v1/users/*` to this service.

| Method | Path | Token | Answer |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | no | `201` the new account, `409` e-mail already registered |
| `POST` | `/auth/login` | no | `200` `{ "access_token": "...", "token_type": "bearer" }`, `401` wrong e-mail or password |
| `GET` | `/users/me` | yes | Own profile |
| `PUT` | `/users/me` | yes | Change `name`, `email`, `mobile` or `preferences`; send only what changes |
| `GET` | `/users/me/notifications` | yes | Own notifications, newest first |
| `POST` | `/users/me/notifications/read` | yes | `204`, all are marked as read |
| `GET` | `/health`, `/ready` | no | Team health format; `503` while MongoDB does not answer |
| `GET` | `/metrics` | no | Prometheus metrics |

Try it at <http://localhost:9090/docs> (Swagger UI, from `src/openapi.json`).

```json
{
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "mobile": "+905551112233",
  "password": "secure-password",
  "preferences": { "currency": "TRY" }
}
```

Invalid input answers `400` with the field names. Errors use the team format
(`docs/api-contracts/error-format.md`).

## How it works

- **Passwords** are stored as bcrypt hashes and never returned.
- **The token** is a JWT (HS256) with the user id in `sub` and the role in `role`. The API Gateway checks it with the
  same `JWT_SECRET_KEY`.
- **Roles:** every new account is a `customer`. The only administrator is the one created on start from `ADMIN_EMAIL`
  and `ADMIN_PASSWORD`. The gateway lets only an administrator change the catalog.
- **One account per e-mail** is guaranteed by a unique index in MongoDB, also for two requests at the same moment.
- **Notifications:** the service listens to `order.*` in RabbitMQ (`docs/api-contracts/events.md`) and stores one
  notification per event. An event that arrives twice gives one notification. A message that fails twice goes to the
  queue `user-service.order-notifications.dead`.

## Code

| Folder | What |
| --- | --- |
| `src/routes/` | HTTP endpoints |
| `src/repositories/` | MongoDB collections `users` and `notifications` |
| `src/middleware/` | Request id, request log, metrics, token check |
| `src/messaging/` | Order events from RabbitMQ |
| `src/discovery/` | Registration in Consul as `user-service` |

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `9090` | |
| `MONGODB_URL` / `MONGODB_DATABASE` | `mongodb://localhost:27017` / `users` | |
| `JWT_SECRET_KEY` | development value | Must be the same in the API Gateway |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma separated |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | empty (no administrator) | Created on start when the e-mail is not used yet |
| `RABBITMQ_URL` | empty (off) | Order events |
| `CONSUL_URL` | empty (off) | Service discovery |
| `SERVICE_ADDRESS` / `SERVICE_PORT` | `localhost` / `PORT` | Address registered in Consul |
| `LOG_LEVEL` | `info` | |

## Run it

With a MongoDB on `localhost:27017`, for example `docker run -d -p 27017:27017 mongo:7`:

```bash
npm install
npm start
```

Or the whole platform: `docker compose -f infra/docker/docker-compose.yml up --build`.

## Tests

```bash
npm test
```

20 Jest tests against a real MongoDB (`MONGODB_URL`, default `localhost:27017`). They use a database of their own and
delete it afterwards.
