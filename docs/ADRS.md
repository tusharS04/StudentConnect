# Architecture Decision Records (ADRs)

Record important decisions so future contributors and AI-assisted
development tools understand not just what exists, but why.

Use this template:

``` md
## ADR-NNN: Short decision title
- Status: Proposed | Accepted | Superseded
- Date:
- Context:
- Decision:
- Alternatives considered:
- Consequences:
- Follow-up:
```

## ADR-001: Start with a modular monolith

-   Status: Accepted
-   Context: The project is a learning-focused product with several
    related domains and initially a small team.
-   Decision: Use one Express API codebase divided into domain modules.
    Run background workers as a separate process from the same codebase
    when needed.
-   Alternatives considered: Microservices from day one; a single
    unstructured Express application.
-   Consequences: Simpler local development and deployment, clear
    boundaries, easier refactoring. Modules must avoid direct access to
    each other's persistence models.
-   Follow-up: Reassess extraction only when independent scaling,
    ownership or fault isolation is a demonstrated need.

## ADR-002: MongoDB is the durable source of truth

-   Status: Accepted
-   Context: MERN learning objective and document-oriented product data.
-   Decision: Store users, posts, listings, orders, conversations and
    messages in MongoDB. Use indexes and transactions selectively.
-   Alternatives considered: PostgreSQL; polyglot persistence at launch.
-   Consequences: Learn document modeling and query planning. Carefully
    design unique constraints, transaction boundaries and relationships.
-   Follow-up: Re-evaluate if relational reporting or transactional
    requirements become dominant.

## ADR-003: Redis is not the system of record

-   Status: Accepted
-   Context: Caching, rate limits, ephemeral presence and job queues
    need fast transient state.
-   Decision: Use Redis for cache/ephemeral state and BullMQ backend;
    persist durable business records in MongoDB.
-   Consequences: Redis outage should degrade nonessential features
    rather than erase orders/messages.
-   Follow-up: Define cache invalidation and queue recovery behavior
    during implementation.
