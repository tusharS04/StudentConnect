# Learning and Implementation Roadmap

Build in vertical slices. Each phase should end with a working feature,
tests, documentation and a short design review.

## Phase 0 --- Foundation

**Learn:** Node event loop, HTTP lifecycle, TypeScript, Express
middleware, environment configuration, Git workflow.

**Build:** - Monorepo or clearly separated `web` and `api` apps. -
TypeScript, linting, formatting and environment validation. - Express
health endpoint and centralized error handling. - MongoDB connection and
structured logging. - CI running lint, typecheck and tests.

**Exit criteria:** reproducible local setup, health check, CI green.

## Phase 1 --- Identity and profiles

**Learn:** password hashing, sessions/tokens, middleware, authorization,
validation, indexes.

**Build:** registration, login, email verification, password reset,
profile CRUD.

**Exit criteria:** tests for invalid credentials, expired token,
unauthorized access, duplicate email and profile ownership.

## Phase 2 --- Knowledge hub

**Learn:** schema design, CRUD, query planning, cursor pagination, file
upload patterns.

**Build:** create/edit/list posts, tags, filters, bookmarks/helpful,
report flow.

**Exit criteria:** stable cursor pagination, correct indexes, bounded
page size, authorization tests.

## Phase 3 --- Discovery and connections

**Learn:** relationship modeling, unique constraints, race conditions,
state transitions.

**Build:** student search, connection request lifecycle, block behavior.

**Exit criteria:** duplicate requests impossible under concurrent
requests; blocked users cannot interact.

## Phase 4 --- Notifications and background jobs

**Learn:** queues, retries, exponential backoff, idempotency, eventual
consistency.

**Build:** in-app notifications, email verification/reset, connection
notifications using BullMQ worker.

**Exit criteria:** retry-safe jobs, failed-job visibility, no duplicate
notification for the same event.

## Phase 5 --- Real-time messaging

**Learn:** WebSockets, Socket.IO rooms, reconnects, delivery semantics,
Redis pub/sub.

**Build:** one-to-one conversation, persisted messages, unread/read
cursor, reconnect history.

**Exit criteria:** offline recipient receives history after reconnect;
unauthorized room join is rejected.

## Phase 6 --- Marketplace

**Learn:** order state machines, concurrency, idempotency, payment
webhooks, reconciliation.

**Build:** listings, search, enquiries; then payment sandbox and order
flow.

**Exit criteria:** duplicate webhook is safe; client cannot mark an
order paid; stale payment can be reconciled.

## Phase 7 --- Accommodation

**Learn:** geospatial queries, privacy boundaries, search filters, abuse
prevention.

**Build:** room/roommate listings, budget/location/date filters,
enquiries and reporting.

**Exit criteria:** private location details are not exposed; filters are
indexed and tested.

## Phase 8 --- Production hardening

**Learn:** observability, load testing, deployment, backups, incident
response, capacity planning.

**Build:** staging/production deployments, metrics, alerts, backup
restore test, load tests and security review.

## Weekly engineering loop

1.  Select one small user-visible capability.
2.  Write acceptance criteria and edge cases.
3.  Design endpoint, schema and indexes.
4.  Implement service logic and validation.
5.  Add unit and integration tests.
6.  Add logs/metrics for important failures.
7.  Update API and architecture docs.
8.  Review trade-offs and record an ADR if the decision is
    consequential.

## Do not add yet

-   Microservices
-   Kafka
-   Kubernetes
-   Elasticsearch/OpenSearch
-   GraphQL
-   Multi-region deployment
-   Complex recommendation models

Add them only after you can describe the concrete limitation they solve
and measure that limitation.
