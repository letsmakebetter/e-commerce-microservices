# Store UI

Web front end of the Group 4 e-commerce project. Built with React, TypeScript and Material UI.

- Owner: Alim Özgür Öztürk (`alim-ozgur-ozturk` branch)

## Pages

| Route | Page |
| --- | --- |
| `/` | Home: deals of the day and categories |
| `/product/:sku` | Product details, add to cart |
| `/cart` | Shopping cart: change quantity, remove items, total |

## How it talks to the backend

All requests go through the API Gateway (`api-gateway/`, port 4000):

| UI call | Gateway path | Service |
| --- | --- | --- |
| Deals | `GET /api/v1/deals` | Product Service |
| Product by SKU | `GET /api/v1/products/sku/{sku}` | Product Service |
| Get cart | `GET /api/v1/cart/{customerId}` | Cart Service |
| Save cart | `POST /api/v1/cart` | Cart Service |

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
