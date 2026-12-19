# Problems we faced and how we fixed them

Notes for the final report (sections 9 Testing and 11 Discussion). Collected
on 19 December 2026 while adding logging, RabbitMQ, Consul, monitoring and the
platform compose file. Owner: Deniz Sismanyazici (2103060009).

## Bugs found

| # | Problem | How we found it | Fix |
| --- | --- | --- | --- |
| 1 | Search answered **500** for every query inside Docker. The cause was a missing package: the async Elasticsearch client needs `aiohttp`, and it was never in `requirements.txt`. | The new central logging. We took the `requestId` of the failed request, searched it in Loki, and the stack trace said `You must have 'aiohttp' installed`. | Added `aiohttp` to `requirements.txt` and a test that builds the real client (`tests/test_search_client.py`). The test fails without the fix. |
| 2 | `/health` said **Elasticsearch: down** while Elasticsearch itself was green. | Opened Elasticsearch directly (`localhost:9200`) and saw it was healthy, so the problem was in our service. | Same cause as 1. The health check catches the error, so it only showed "down". |
| 3 | The tests never caught bug 1. | After the fix: all tests passed before it too. | Every search test used a fake Elasticsearch, so the real client was never built. Lesson: keep at least one test that uses the real library, even without a real server. |
| 4 | The Product Service CI had failed since it was added: **tests** stopped with exit code 4. | Opened the run on GitHub Actions, then ran plain `pytest` locally: `No module named 'app'`. Locally the tests had always been run with `python -m pytest`, which adds the folder to the import path and hid the problem. | Added `pythonpath = .` to `pytest.ini`, so plain `pytest` (as CI runs it) works. |
| 5 | The same CI's **Docker job** failed too. It starts the container without a database and expects `/ready` to answer 503, but the app exited at start-up because it created the tables right away. | Same GitHub Actions run, then started the service locally with a wrong database address. | Start-up now tries once and, if PostgreSQL is not there, keeps trying in the background (`app/db/startup.py`). `/ready` answers 503 until the tables exist. Tested with a database that is created only after the service started: 503, then 200 with the demo catalog. |

## Design problems

| # | Problem | Fix |
| --- | --- | --- |
| 6 | The search index went out of date: after a product changed, someone had to call the reindex endpoint by hand. | The Product Service sends an event to RabbitMQ after each change, and a listener updates Elasticsearch. The listener reads the product again from PostgreSQL, so old or repeated events cannot put wrong data in the index. |
| 7 | The search index is empty on the very first start. | In the platform compose file a one-time container (`products-reindex`) fills it once the service is healthy. |
| 8 | Services started from different compose files could not reach each other (each file gets its own Docker network). Prometheus could not reach the Product Service. | Every compose file uses the same network name, `ecommerce`. |
| 9 | Port clash: Prometheus uses 9090 by default, which is the User Service port. Grafana uses 3000, which is the store UI port. | Prometheus is on 9092 and Grafana on 3001 on the host. |
| 10 | Containers start in random order, and RabbitMQ or Consul may not be ready when the Product Service starts. | The service connects to both in the background and retries (1, 2, 4 ... 30 seconds). It never fails to start because of them. |
| 11 | If RabbitMQ is down, should a product change fail? | No. The change is saved, a warning is logged, `/health` shows degraded. Search can be rebuilt with reindex. |
| 12 | A message that keeps failing would be retried forever. | It is retried once, then RabbitMQ moves it to a `.dead` queue where it can be seen. |
| 13 | Metrics with the real path (`/api/v1/products/301671`) would create one time series per product and slow Prometheus down. | Metrics use the route template (`/api/v1/products/{product_id}`). |
| 14 | The logging stack logged itself, and Grafana filled with its own lines. At first they were filtered by compose project name, which stopped working once the stack was included in the platform compose file. | Filtered by service name (`loki`, `alloy`, `prometheus`, `blackbox`, `grafana`) instead. |
| 15 | While RabbitMQ was starting, the RabbitMQ library logged every failed attempt as an **error**, so the Grafana error panel filled up during a normal start. | Hid that library's connection logger. Our own code logs one warning per attempt instead. |

## Order Service design

| # | Problem | Fix |
| --- | --- | --- |
| 16 | An order changes two services (stock in the Product Service, the order in MySQL) and there is no transaction across services. | Each step undoes its own work when a later step fails: reserved stock is given back when another item is out of stock, when the card is declined, and when a paid order is cancelled. |
| 17 | If the client sent the price, anyone could change it. | The client sends only sku and quantity. The price is read from the Product Service. |
| 18 | A double click on Pay would place two orders and take the stock twice. | The store sends an Idempotency-Key; the same key returns the first order. Stripe gets its own key per order, so a retry is not charged twice. |
| 19 | Testing payments needs a Stripe account. | Without a key the payment is simulated, and it answers like Stripe's test cards (pm_card_visa pays, pm_card_chargeDeclined is declined). |
| 20 | The Java service could not be compiled on the laptop or in the cloud workspace (no access to Maven). | Built and tested on GitHub Actions from a test branch; the 17 tests passed on the first run. |

## Set-up problems

| # | Problem | Fix |
| --- | --- | --- |
| 21 | `docker compose` said the file did not exist. | The command was run from the home folder. It has to be run from the project folder (`cd e-commerce-microservices`). |
| 22 | The store UI's `package-lock.json` downloads 5 packages from a Chinese npm mirror (`registry.npmmirror.com`). `npm ci` fails on networks that block it. | Not fixed (store UI is Alim's). Noted in `docs/architecture/platform.md`. |
| 23 | The Cart Service tests could not run offline: Gradle downloads itself the first time. | They run in the CI workflow on GitHub instead, and passed there on 20 December 2026. |

## Known limits we kept

- An event can be lost if the service crashes between saving a change and
  sending the event. The outbox pattern would fix it; for search, a reindex
  covers it.
- Consul runs in dev mode (one node, in memory) and Grafana has no login.
  Fine for a local demo, not for production.

## What was checked on a real machine

On Deniz's Mac, with Docker: the Product Service, PostgreSQL, Elasticsearch,
RabbitMQ, Consul, Loki, Alloy, Prometheus and the blackbox exporter all ran.
RabbitMQ had both queues, Consul showed the service as passing, Prometheus
found the service through Consul and read its metrics and RabbitMQ's, and
after the fix the index held all 12 products and search returned results.
Grafana loaded both dashboards and both data sources. On GitHub, the new
Platform workflow passed on the first push.

On 20 December 2026 the whole system was started together in GitHub Actions,
from a test branch that merged all three member branches: every service's
tests passed (gateway, store UI, User, Cart, Product, Order), all six images
built, the gateway reported every service up, and an order for 2 units of
sku2441 came back PAID (291.98 USD) while the stock went from 24 to 22.
Both the Product and Order Services were registered in Consul and scraped
by Prometheus.
