# Architecture

SFWE415 Group 4 - Multi-Language E-Commerce Platform.
This file covers the platform as a whole and then the Product Service in
detail. Owner of the Product Service: Deniz Sismanyazici (2103060009).

## 1. Platform context

Five services, each in its own language, each with its own data store. Nothing
reads another service's database; they talk over HTTP.

```mermaid
flowchart TB
    Shopper(["Shopper"])

    subgraph Edge["Entry point"]
        UI["Frontend<br/>React, JavaScript"]
        GW["API Gateway<br/>TypeScript, Express"]
    end

    subgraph Services["Business services"]
        US["User Service<br/>Node.js, Express<br/>registration, login, JWT"]
        PS["Product Service<br/>Python, FastAPI<br/>catalog, inventory, search"]
        OS["Order Service<br/>Java, Spring Boot<br/>orders, payment"]
    end

    subgraph Data["Data stores"]
        MG[("MongoDB<br/>users")]
        PG[("PostgreSQL<br/>catalog")]
        ES[("Elasticsearch<br/>search index")]
        MY[("MySQL<br/>orders")]
    end

    Stripe(["Stripe<br/>payments"])

    Shopper --> UI
    UI --> GW
    GW --> US
    GW --> PS
    GW --> OS

    US --> MG
    PS --> PG
    PS --> ES
    OS --> MY
    OS --> Stripe

    OS -. "price and stock<br/>for a sku" .-> PS

    classDef mine fill:#1f6feb,stroke:#1f6feb,color:#fff
    class PS,PG,ES mine
```

The blue boxes are this branch's scope. The diagram shows the design in the
brief; how the services are actually run together is in
[`platform.md`](platform.md).

The dotted arrow is the only service-to-service call in the design: when an
order is placed, the Order Service asks the Product Service for the price and
the stock of a sku instead of reading the catalog database. That is what keeps
"database per service" true rather than nominal.

### Local ports

| Component | Port | Language |
| --- | --- | --- |
| Frontend | 3443 (HTTPS), 3000 | TypeScript (React) |
| API Gateway | 4000 | TypeScript |
| User Service | 9090 | JavaScript (Node.js) |
| **Product Service** | **8000** | **Python** |
| Cart Service | 8080 | Java |
| Order Service | 8082 | Java |

## 2. Product Service, inside

```mermaid
flowchart TB
    subgraph API["HTTP layer - app/routers/"]
        H["health_router<br/>/health, /ready"]
        P["product_router<br/>/api/v1/products"]
        C["catalog_router<br/>categories, brands, deals"]
        S["search_router<br/>/api/v1/search, /api/v1/index"]
    end

    subgraph Validation["Validation - app/schemas.py"]
        V["Pydantic models<br/>reject bad input before it reaches the database"]
    end

    subgraph Logic["Business rules - app/services/"]
        PSV["product_service<br/>sku uniqueness, stock cannot go negative"]
    end

    subgraph Access["Data access - app/repositories/"]
        R["product_repository"]
        F["filters.py<br/>query and sort builder"]
    end

    subgraph Index["Search - app/search/"]
        Q["query.py<br/>Elasticsearch query builder"]
        IX["indexer.py<br/>rebuilds the index from PostgreSQL"]
    end

    PGDB[("PostgreSQL<br/>products, variants, deals")]
    ESDB[("Elasticsearch<br/>products index")]

    P --> V --> PSV --> R --> PGDB
    C --> R
    S --> Q --> ESDB
    S --> IX
    IX --> R
    IX --> ESDB
    H --> PGDB
    H --> ESDB
    R --> F
```

Each layer has one job, so a change stays in one place: a new filter touches
`filters.py`, a new rule touches `product_service.py`, a new endpoint touches a
router. The query and filter builders take no database connection, which is why
they can be unit tested without PostgreSQL.

## 3. Browsing versus searching

Two endpoints answer "find me products", from two different stores, on purpose.

```mermaid
flowchart LR
    UI["Frontend"]

    UI -->|"filters only<br/>GET /api/v1/products"| PS1["Product Service"]
    UI -->|"shopper typed a term<br/>GET /api/v1/search"| PS2["Product Service"]

    PS1 --> PG[("PostgreSQL<br/>exact filters<br/>stable paging<br/>always available")]
    PS2 --> ES[("Elasticsearch<br/>relevance, typos<br/>facet counts")]

    PG -.->|"reindex"| ES
```

Both accept the same filter names (`category`, `brand`, `minPrice`, ...), so
the frontend keeps one piece of filter state and only swaps the URL when the
shopper types something into the search box.

## 4. Placing an order

The brief's example flow, as the services actually implement it.

```mermaid
sequenceDiagram
    autonumber
    actor Shopper
    participant UI as Frontend
    participant GW as API Gateway
    participant PS as Product Service
    participant OS as Order Service
    participant ST as Stripe
    participant MQ as RabbitMQ
    participant US as User Service

    Shopper->>UI: presses "Place order"
    UI->>GW: POST /api/v1/orders (JWT)
    GW->>GW: check the token
    GW->>OS: POST /orders with the customer id of the token

    OS->>PS: GET /api/v1/products/sku/{sku}
    PS-->>OS: price, title, stock

    OS->>PS: POST /api/v1/products/{id}/stock {delta: -1}
    alt enough stock
        PS-->>OS: 200, new stock level
        OS->>ST: charge the card
        ST-->>OS: payment confirmed
        OS->>OS: status PAID, invoice
        OS->>MQ: order.paid
        OS-->>GW: 201 order created
        GW-->>UI: order confirmation
        MQ->>US: order.paid
        US->>US: store a notification for the customer
    else not enough stock
        PS-->>OS: 409 with how many are left
        OS-->>GW: 409 out of stock
        GW-->>UI: "only N left" message
    end
```

Taking the stock is the step that matters for correctness. The Product Service refuses to
take stock below zero, so two shoppers buying the last item cannot both
succeed; the second gets a 409 that says how many units are actually left.
Double-clicking "Place order" hits the same path twice and is handled the same
way. There are tests for both, in
`products-cna-microservice/tests/test_misuse.py`.

## 5. Keeping the search index in step

```mermaid
flowchart LR
    subgraph Auto["Every change - through the message broker"]
        B1["Catalog change<br/>committed in PostgreSQL"] --> B2["Product Service sends<br/>product.updated, product.stock_changed, ..."]
        B2 --> B3[["RabbitMQ"]]
        B3 --> B4["Search listener reads PostgreSQL<br/>and updates Elasticsearch"]
    end

    subgraph Manual["Full rebuild - still available"]
        A2["POST /api/v1/index/reindex"] --> A3["Elasticsearch<br/>rebuilt from PostgreSQL"]
    end
```

PostgreSQL is the source of truth; Elasticsearch is a derived read model that
can be thrown away and rebuilt. Losing it costs search, not the catalog, and
`/health` reports `degraded` rather than the service failing.

Every change now reaches the index a moment after it is committed, through
RabbitMQ. The full reindex is kept for the first start and for recovering
after Elasticsearch was down. Details:
[`messaging-and-discovery.md`](messaging-and-discovery.md).
