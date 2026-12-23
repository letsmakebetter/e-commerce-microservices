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
| Sign in, create account, profile | `POST /api/v1/auth/login`, `/auth/register`, `GET /api/v1/users/me` | User Profile |
| Place, list, cancel orders | `POST`, `GET /api/v1/orders`, `POST /api/v1/orders/{id}/cancel` | Order Service |

## Accounts, carts and orders

- A guest has a cart with a random id (`guest-...`) kept in the browser. After signing in it moves into the cart of
  the account (`user-<id>`).
- The access token is kept in `localStorage` and sent as `Authorization: Bearer`. When it expires the user is
  signed out and asked to sign in again.
- Payment runs in test mode with Stripe's test cards; no card number is asked for. Prices are not sent with an
  order, the Order Service reads them from the Product Service.
- Each checkout has an `Idempotency-Key`, so trying again after a timeout does not pay twice.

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
