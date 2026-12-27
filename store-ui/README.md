# Store UI

Web front end of the Group 4 e-commerce project. Built with React, TypeScript and Material UI.

- Owner: Alim Özgür Öztürk (`alim-ozgur-ozturk` branch)

## Pages

| Route | Page |
| --- | --- |
| `/` | Home: deals of the day and categories |
| `/product/:sku` | Product details, add to cart |
| `/cart` | Shopping cart: change quantity, remove items, total |
| `/search?q=`, `/search?category=` | Search results, products of a category |
| `/login`, `/register` | Sign in, create an account |
| `/checkout` | Pay with a test card and place the order (needs an account) |
| `/orders` | Own orders, cancel and refund (needs an account) |
| `/orders/:id/invoice` | Invoice of a paid order, can be printed or saved as PDF (needs an account) |
| `/notifications` | What happened to own orders (needs an account) |

## How it talks to the backend

All requests go through the API Gateway (`api-gateway/`, port 4000):

| UI call | Gateway path | Service |
| --- | --- | --- |
| Deals | `GET /api/v1/deals` | Product Service |
| Product by SKU | `GET /api/v1/products/sku/{sku}` | Product Service |
| Search | `GET /api/v1/search?q=` | Product Service (Elasticsearch) |
| Products of a category | `GET /api/v1/products?category=` | Product Service |
| Get cart | `GET /api/v1/cart/{customerId}` | Cart Service |
| Save cart | `POST /api/v1/cart` | Cart Service |
| Clear cart | `DELETE /api/v1/cart/{customerId}` | Cart Service |
| Sign in, create account, profile | `POST /api/v1/auth/login`, `/auth/register`, `GET /api/v1/users/me` | User Service |
| Notifications | `GET /api/v1/users/me/notifications`, `POST .../read` | User Service |
| Place, list, cancel orders, invoice | `POST`, `GET /api/v1/orders`, `POST /api/v1/orders/{id}/cancel`, `GET /api/v1/orders/{id}/invoice` | Order Service |

## Accounts, carts and orders

- A guest has a cart with a random id (`guest-...`) kept in the browser. After signing in it moves into the cart of
  the account (`user-<id>`).
- The access token is kept in `localStorage` and sent as `Authorization: Bearer`. When it expires the user is
  signed out and asked to sign in again.
- Payment runs in test mode with Stripe's test cards; no card number is asked for. Prices are not sent with an
  order, the Order Service reads them from the Product Service.
- Each checkout has an `Idempotency-Key`, so trying again after a timeout does not pay twice.

- A product on offer is shown, put into the cart and charged with its deal price.

## HTTPS

The Docker image serves the store on port 80 and, encrypted, on port 443 (`https://localhost:3443` in Docker Compose).
nginx sends `/api` to the gateway, so page and API share one encrypted address. A self-signed certificate is made on
the first start (`tls-certificate.sh`); mount `store.crt` and `store.key` in `/etc/nginx/tls` to use a real one.

## Prerequisites

- Node.js 18+

## Configuration

Copy `.env.example` to `.env.local`.

| Variable | Default | Description |
| --- | --- | --- |
| `REACT_APP_USE_MOCKS` | `true` | `true` uses mock JSON data in `src/mocks`, `false` calls the real services. |
| `REACT_APP_API_GATEWAY_URL` | `http://localhost:4000/` | API Gateway base URL |

## Run locally

```bash
npm install
npm start
```

Open http://localhost:3000.

## Tests and build

```bash
npm test
npm run build
```
