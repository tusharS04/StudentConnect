# System Architecture

## 1. Architecture decision

Start with a **modular monolith**: one deployable Node.js API with
clearly separated domain modules. Use background workers as a separate
process from the same codebase when asynchronous jobs are introduced.

This gives strong domain boundaries without premature
distributed-systems complexity.

## 2. High-level architecture

``` mermaid
flowchart TB
    U[Student / Admin] --> WEB[React Web App]
    WEB -->|HTTPS REST| API[Node.js + Express API]
    WEB <-->|WebSocket| RT[Socket.IO Gateway]

    API --> AUTH[Identity & Access]
    API --> DISC[Discovery & Connections]
    API --> MSG[Messaging]
    API --> MARKET[Marketplace & Orders]
    API --> HOME[Accommodation]
    API --> KNOW[Knowledge Hub]
    API --> NOTIF[Notification Module]

    AUTH --> DB[(MongoDB)]
    DISC --> DB
    MSG --> DB
    MARKET --> DB
    HOME --> DB
    KNOW --> DB
    NOTIF --> DB

    API --> REDIS[(Redis)]
    RT --> REDIS
    API --> Q[BullMQ Queues]
    Q --> WORKER[Background Worker]
    WORKER --> DB
    WORKER --> MAIL[Email Provider]
    WORKER --> STORE[Object Storage]

    MARKET --> PAY[Payment Provider]
    PAY -->|Signed webhook| API
    API --> STORE
```

## 3. Request flow

1.  React sends an HTTPS request with an access token or secure session.
2.  Express middleware assigns a request ID, applies rate limits,
    authenticates the caller and validates input.
3.  Route handler calls an application service.
4.  Service enforces authorization and business rules.
5.  Repository/data-access layer reads or writes MongoDB.
6.  For slow or retryable work, the service writes an outbox/job record
    and enqueues work.
7.  Worker processes email, notifications or image processing.
8.  API returns a bounded response with pagination metadata.

Do not put business logic in route handlers or Mongoose hooks. Keep side
effects explicit.

## 4. Module boundaries

Each module owns its business rules and persistence access.

``` text
src/
  app.ts
  server.ts
  config/
  common/
    errors/
    middleware/
    validation/
    logger/
  modules/
    identity/
    profiles/
    discovery/
    connections/
    messaging/
    marketplace/
    accommodation/
    knowledge/
    notifications/
    moderation/
  infrastructure/
    database/
    redis/
    queue/
    storage/
    payments/
    email/
  workers/
  tests/
```

A module may expose application-level functions to other modules. Avoid
importing another module's model directly. Prefer an explicit service
interface or event.

## 5. Infrastructure: when and why

  -----------------------------------------------------------------------
  Component               Use it for              Do not use it for
  ----------------------- ----------------------- -----------------------
  MongoDB                 Durable domain records  Every transient counter
                          and flexible documents  or lock

  Redis                   Cache, rate limits,     Sole source of truth
                          presence, short-lived   for orders/messages
                          state, queue backend    

  Socket.IO               Real-time message       Durable message storage
                          delivery and events     

  BullMQ                  Retryable background    Synchronous
                          jobs and delayed tasks  request/response

  Object storage          Images and documents    Storing large binary
                                                  files in MongoDB

  Email provider          Verification, reset,    In-app notification
                          transaction email       history

  Payment provider        Payment collection and  Trusting client payment
                          provider-side status    callbacks

  -----------------------------------------------------------------------

## 6. Pagination and query strategy

-   Use cursor pagination for feeds, messages and large listings.
-   Sort deterministically, e.g. `createdAt DESC, _id DESC`.
-   Use a compound index matching the filter and sort.
-   Enforce a maximum page size, e.g. 50.
-   Return `items` and an opaque `nextCursor`; avoid expensive total
    counts on every feed request.
-   Use offset pagination only for small admin tables where page numbers
    are needed.

## 7. Caching strategy

Cache only data that can tolerate staleness: - Public
institution/category metadata. - Popular search suggestions. -
Read-heavy public profile snippets where privacy rules are respected.

Use cache-aside with short TTLs and explicit invalidation on writes.
Never cache authorization decisions or payment state as the authority.
Avoid caching private user data until cache-key isolation and
invalidation are designed.

## 8. Messaging architecture

-   MongoDB is the durable message store.
-   Socket.IO delivers new-message events to online participants.
-   Redis adapter enables multiple Socket.IO instances to share room
    events when horizontally scaled.
-   Client reconnects using last seen message cursor and fetches missed
    messages from the API.
-   Use message IDs and client-generated idempotency keys to avoid
    duplicate sends.
-   Presence/typing state can be ephemeral in Redis.

## 9. Payment architecture

1.  API creates an order in `payment_pending`.
2.  API creates a payment intent/order with the payment provider.
3.  Client completes provider checkout.
4.  Provider sends a signed webhook.
5.  API verifies signature and idempotency, stores provider event ID,
    and transitions the order.
6.  A worker sends notifications and triggers fulfilment workflow.
7.  Reconciliation job checks stale pending payments.

Do not mark an order paid based only on a browser redirect. Do not store
card data.

## 10. Scaling path

**Stage 1:** Single API deployment + MongoDB + managed storage.

**Stage 2:** Add Redis for rate limits/cache and BullMQ for jobs; run
worker separately.

**Stage 3:** Add multiple API instances behind a load balancer;
configure Socket.IO Redis adapter; use managed database backups and
monitoring.

**Stage 4:** Extract a module only when there is a measured reason:
independent scaling, separate release cadence, team ownership, fault
isolation or compliance boundary. Messaging or media processing may be
candidates.

## 11. Failure handling

-   External providers time out: bounded retries with exponential
    backoff and jitter.
-   Queue job fails: retry, then dead-letter/failed-job review.
-   Duplicate webhook: idempotency record makes processing safe.
-   Redis unavailable: core durable operations should continue where
    possible; degrade cache and presence.
-   Socket disconnect: client fetches missed messages from MongoDB.
