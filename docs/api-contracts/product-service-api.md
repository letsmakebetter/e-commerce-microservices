# Product Service API contract

Service: `products-cna-microservice` - Python, FastAPI, PostgreSQL, Elasticsearch
Owner: Deniz Sismanyazici (2103060009)
Local base URL: `http://localhost:8000`
Live specification: `http://localhost:8000/openapi.json`, browsable at `/docs`
Committed copy: `products-cna-microservice/docs/openapi.json`

This is what the other services and the frontend can rely on. Anything below
that has to change in a breaking way gets announced to the team before it is
merged into `main`.

## What this service owns

The `products`, `variants` and `deals` tables in PostgreSQL, and the
`products` index in Elasticsearch. No other service reads or writes them.

## Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health`, `/ready` | Shared health contract |
| GET | `/api/v1/products` | Browse: filter, sort, page (PostgreSQL) |
| POST | `/api/v1/products` | Create. `201` + `Location` header |
| GET | `/api/v1/products/{id}` | One product |
| PUT | `/api/v1/products/{id}` | Full replace |
| PATCH | `/api/v1/products/{id}` | Partial update |
| DELETE | `/api/v1/products/{id}` | `204` on success |
| POST | `/api/v1/products/{id}/stock` | Inventory movement |
| GET | `/api/v1/products/sku/{sku}` | Resolve a variant sku to its product, with its `dealPrice` |
| GET | `/api/v1/categories` `/departments` `/brands` `/deals` | Catalog lookups |
| GET | `/api/v1/search` | Search (Elasticsearch), with facets |
| GET | `/api/v1/search/suggest` | Type-ahead |
| POST | `/api/v1/index/reindex` | Rebuild the index from PostgreSQL |

## Filters

Identical names on `/api/v1/products` and `/api/v1/search`, on purpose: the
frontend keeps one filter state and only swaps the URL when a search term is
typed.

| Parameter | Type | Meaning |
| --- | --- | --- |
| `q` | string | Free text. Substring match when browsing, relevance ranking when searching |
| `category` | string | Prefix match: `Electronics` also returns `Electronics/Computers/Laptops` |
| `department` | string | Exact, case insensitive |
| `brand` | string | Exact, case insensitive |
| `minPrice`, `maxPrice` | number | Inclusive range |
| `minRating` | number 0-5 | Inclusive lower bound |
| `inStock` | boolean | `true` keeps `stock > 0` |
| `sort` | enum | `price`, `-price`, `rating`, `-rating`, `title`, `-title`, `lastUpdated`, `-lastUpdated`; search also accepts `relevance` |
| `page`, `limit` | integer | One-based, `limit` capped at 100 |

Anything invalid is rejected with `400 VALIDATION_ERROR` and a per-field
explanation. Unknown parameters are ignored.

## Product document

```json
{
  "_id": "301671",
  "title": "Evening Platform Pumps",
  "shortDescription": "Evening Platform Pumps",
  "description": "Evening platform pumps ...",
  "department": "Shoes",
  "category": "Shoes/Women/Pumps",
  "price": "145.99",
  "currency": "USD",
  "rating": "4.5",
  "stock": 24,
  "brand": "Guess",
  "thumbnail": "../assets/images/deals/shoes.jpg",
  "image": "../assets/images/deals/shoes.jpg",
  "attributes": { "brand": "Guess" },
  "secondaryAttributes": { "style": "Designer", "type": "Platform" },
  "variants": [
    { "sku": "sku2441",
      "attributes": { "size": { "US": "6" }, "color": "blue" },
      "secondaryAttributes": { "width": "B", "heelHeight": 5.0 } }
  ],
  "lastUpdated": "2026-11-01T00:00:00+00:00"
}
```

Things the other services depend on:

- **`_id` is a string**, not a number. Seed ids look like `301671`; generated
  ids are UUIDs. Treat it as opaque.
- **`price` and `rating` are JSON strings** carrying exact decimals, so money
  never goes through a float. Parse them, do not compare them as text.
- **A variant `sku` is unique across the whole catalog.** Creating or updating
  a product with a sku another product owns answers `409`. The Order Service
  can therefore store a bare sku and resolve it with
  `GET /api/v1/products/sku/{sku}`.
- **`dealPrice`** is only in the answer of `/products/sku/{sku}`: the price of the
  deal on that sku as a string, or `null`. When it is set, it is the price to show
  and to charge.
- `brand` is a first-class field and is also mirrored into `attributes.brand`,
  which is where the original catalog data carried it.

## Inventory

```http
POST /api/v1/products/{id}/stock
{ "delta": -2 }
```

`delta` is negative to reserve and positive to restock. Taking stock below zero
answers `409` with `{"requested": n, "available": m}` instead of overselling.
`delta: 0` is rejected.

The brief's timeline mentions an Inventory Service. The component list puts
inventory inside the Product Service, which is where it lives today; if the
team splits it out later, this endpoint and the `stock` field move with it and
nothing else changes.

## Who calls what

| Caller | Endpoint | Why |
| --- | --- | --- |
| Frontend | `GET /api/v1/products`, `/categories`, `/deals` | Browsing |
| Frontend | `GET /api/v1/search`, `/search/suggest` | Search box |
| Frontend | `GET /api/v1/products/{id}` | Product detail page |
| Order Service | `GET /api/v1/products/sku/{sku}` | Price and title when an item is ordered |
| Order Service | `POST /api/v1/products/{id}/stock` | Reserve stock when an order is placed |
| API Gateway | all of the above | Routing and authentication |

Write endpoints are catalog maintenance. They are not authenticated yet; once
the gateway issues JWTs they should be limited to an admin role.
