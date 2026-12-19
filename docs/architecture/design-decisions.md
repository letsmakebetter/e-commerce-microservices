# Design decisions - Product Service

Why the Product Service is built the way it is. Each entry gives the decision,
the reason, and what was rejected. Written so it can be defended in the demo,
not just read.

Owner: Deniz Sismanyazici (2103060009). Code: `products-cna-microservice/`.

---

## 1. Why PostgreSQL *and* Elasticsearch

**Decision.** PostgreSQL stores the catalog. Elasticsearch stores a copy of it
that only the search endpoints read.

**Why.** They answer different questions. A shopper filtering by category and
price wants exact, complete, reliably ordered results - that is a relational
query. A shopper typing "labtop" wants relevance ranking and typo tolerance -
that is a search engine. Making PostgreSQL do fuzzy ranking, or making
Elasticsearch the system of record for money and stock, means doing one of the
two jobs badly.

**Rejected.** Elasticsearch alone. It has no transactions and no foreign keys;
reserving stock needs both. Also, losing the cluster would lose the catalog.

**The obvious objection - "so the same data is stored twice?"** Yes, and that
is deliberate. PostgreSQL is the source of truth; Elasticsearch is a *derived
read model*. It can be deleted and rebuilt from PostgreSQL with one call
(`POST /api/v1/index/reindex`). They can drift for a few seconds, which is
acceptable for a search box and not acceptable for a price, which is why the
product detail page reads the price from PostgreSQL, not from a search hit.

---

## 2. Why search is not a separate microservice

**Decision.** Search lives inside the Product Service.

**Why.** The brief puts it there: the Product Service is responsible for
"product search and filtering" and lists Elasticsearch among its technologies.
There is also a design reason: a separate search service would own an index
derived entirely from another service's data, so every catalog change would
need a second network hop to stay correct, and the two services could never be
deployed independently in practice - which is the whole point of splitting one.

**Rejected.** A `search-cna-microservice` of its own. It was actually built
first and then folded in; the Node.js version is still in the local
`nodejs-attempt` branch.

---

## 3. Why product ids are strings

**Decision.** `_id` is a string: `"301671"` for seed data, a UUID for products
created through the API.

**Why.** The frontend and the Order Service pass ids around as opaque values.
An auto-incrementing integer also leaks how many products exist and makes two
environments' ids collide when data is imported.

---

## 4. Why a variant sku is unique across the whole catalog

**Decision.** A sku identifies one buyable item platform-wide. Creating or
updating a product with a sku another product owns returns `409`.

**Why.** The cart and the order store a bare sku. If two products could share
one, `GET /api/v1/products/sku/{sku}` would be ambiguous and an order could be
charged for the wrong item. Uniqueness is enforced by a primary key in
PostgreSQL, not only by a check in the service, so two concurrent requests
cannot both win.

---

## 5. Why prices are JSON strings

**Decision.** `price` and `rating` are serialised as strings: `"145.99"`.

**Why.** JSON numbers are IEEE floats in most parsers, and `0.1 + 0.2` is not
`0.3`. Money must not go through a float. PostgreSQL stores `NUMERIC(12,2)` and
the API hands over exact decimals for the client to parse.

---

## 6. Why inventory is in this service

**Decision.** `stock` is a column on the product, changed through
`POST /api/v1/products/{id}/stock` with a signed delta.

**Why.** The brief's component list gives the Product Service "product
listings, categories, and inventories". Stock is also the field most tightly
coupled to the product itself.

**Note.** The brief's timeline mentions an Inventory Service. If the team
splits it out later, this endpoint and the `stock` column move together and
nothing else in the API changes - which is the point of keeping the contract
narrow.

---

## 7. How overselling is prevented

**Decision.** The service refuses to take stock below zero and answers `409`
with how many units are actually left.

**Why.** Two shoppers can press "buy" on the last item at the same moment, and
one shopper can double-click the button. Both look identical to the service:
the same request, twice. A check-then-write in application code is not enough
on its own, so the database constraint `stock >= 0` has the final word and the
loser gets a clear error instead of a 500.

Tested in `tests/test_misuse.py`: repeated clicks, twenty-five sequential
reservations, and ten concurrent shoppers reserving three units each from a
stock of eighteen.

---

## 8. Why the write endpoints have no authentication

**Decision.** `POST`, `PUT`, `PATCH`, `DELETE` and the stock endpoint are open
today.

**Why.** In this architecture the API Gateway is the place that verifies JWTs;
putting the same check in every service duplicates it four times. The gateway
is component 4 of the brief and is not written yet.

**Honest limitation.** Until it exists, these endpoints are unprotected. It is
written down in the README and the API contract rather than left for a marker
to discover.

---

## 9. Why the sort always ends with the product id

**Decision.** Every ordering appends `ORDER BY ... , id ASC`.

**Why.** All seeded products share one `lastUpdated` value, and many share a
price. PostgreSQL gives no ordering guarantee between rows that tie, so
`LIMIT/OFFSET` paging can return a row on page 1 and again on page 2 while
another row is never returned at all. This was a real bug: a reindex pulled
twelve products and got eight distinct ones. The tie breaker fixes it, and
there is a test per sort option.

---

## 10. Why text typed by a shopper is escaped

**Decision.** `%`, `_` and `\` in `q` and `category` are escaped before they
reach SQL `LIKE`.

**Why.** They are `LIKE` wildcards. Unescaped, a search for `%` matches the
entire catalog, which looks to the shopper like the filter is broken. Separate
from SQL injection - the queries are parameterised, so injection is not
possible either; this is about the search giving a sensible answer.

---

## 11. Why the service starts even when its dependencies are down

**Decision.** Missing Elasticsearch gives `/health` status `degraded` with HTTP
503 and search answers 503 with a message naming the fix. The process keeps
running.

**Why.** In Docker Compose the service and the cluster start together, and
Elasticsearch takes longer. A service that exits when a dependency is missing
crash-loops instead of reporting the real problem. `/health` answers in
milliseconds even while the cluster is unreachable, because the driver is given
a short ping timeout - without that it retried for about twenty seconds, which
is longer than the Docker health check allows.

---

## 12. Why the tests need a real PostgreSQL but not a real Elasticsearch

**Decision.** API tests run against PostgreSQL; Elasticsearch is a stub.

**Why.** The catalog queries use JSONB columns, `ILIKE` with escape
characters and `NUMERIC` types. SQLite accepts the SQL and behaves differently,
so a passing test would prove nothing. For Elasticsearch, what matters is the
query the service builds, and the stub records it exactly; requiring a cluster
would mean nobody on the team could run the suite.

## 13. Why events are sent after the commit, and say so little

**Decision.** The event is sent only after PostgreSQL has committed the change,
and it carries the product id plus a small summary, not the whole product.
The search listener reads the product again from PostgreSQL.

**Why.** An event sent before the commit could describe a change that is then
rolled back. A thin event plus a fresh read means duplicates and late events
are harmless: whatever order they arrive in, the index ends up equal to
PostgreSQL. There is a test where an "updated" event arrives after the
product was deleted, and the product is removed, not brought back.

**Honest limitation.** If the process dies between the commit and the send,
that one event is lost. The outbox pattern would fix it; for search, a
reindex covers it.

## 14. Why RabbitMQ or Consul being down does not stop the service

**Decision.** Both connect in the background and keep retrying. A write
succeeds even when the event cannot be sent; `/health` reports `degraded`.

**Why.** The same reason as decision 11: containers start in any order, and
the catalog matters more than the extras. Turning a broker outage into failed
orders would make the platform less reliable, not more.

---

## Questions worth rehearsing

1. Why two databases for one service? *(1)*
2. Is the data duplicated, and what happens if the two disagree? *(1)*
3. Why isn't search its own microservice? *(2)*
4. What does "database per service" mean here, and where could it have been
   broken? *(1, 6 - the Order Service asks over HTTP instead of reading the
   catalog database)*
5. Two shoppers buy the last item at the same moment. What happens? *(7)*
6. A shopper double-clicks "Place order". What happens? *(7)*
7. Why can't the Order Service just read the price from the database? *(4, 6)*
8. Which part of this is not secure yet, and why? *(8)*
9. What breaks if Elasticsearch goes down? *(1, 11)*
10. What is the hardest bug you found, and how? *(9)*
11. What happens if RabbitMQ is down when stock changes? *(13, 14)*
12. Two events for the same product arrive in the wrong order. What ends up in
    the index? *(13)*
13. How does the gateway find the Product Service? *(messaging-and-discovery.md, section 2)*
