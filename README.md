# StudentConnect --- Project Blueprint

A student-focused community platform combining peer discovery,
messaging, a student marketplace, accommodation discovery, and knowledge
sharing.

## Product principle

Optimize for **student utility, trust, and meaningful outcomes**, not
follower counts or attention-maximizing social mechanics.

## UI/UX wireframe

See [the UI/UX wireframe](docs/UI_UX_WIREFRAME.html) for the proposed first-visit sign-in/register screen and signed-in Home dashboard. The [design notes](docs/UI_UX_WIREFRAME.md) map each destination to the implemented product features.

## Learning objective

Use this project to learn backend engineering through real product
problems: - REST API design, validation, authentication, authorization -
MongoDB data modeling, indexes, aggregation, transactions - Modular
monolith architecture and domain boundaries - Pagination, filtering,
search, caching, rate limiting - Real-time communication and
asynchronous processing - Payment lifecycle, webhooks, idempotency,
order state machines - Observability, testing, security, deployment and
system design

## Recommended stack

  -----------------------------------------------------------------------
  Layer                               Initial choice
  ----------------------------------- -----------------------------------
  Frontend                            React + TypeScript + Vite

  Backend                             Node.js + Express + TypeScript

  Database                            MongoDB + Mongoose

  Cache / ephemeral state             Redis

  Real-time                           Socket.IO

  Background jobs                     BullMQ + Redis

  File storage                        S3-compatible object storage (or
                                      Cloudinary for an early prototype)

  Email                               Resend / SendGrid / AWS SES

  Payments                            Razorpay for India; Stripe where
                                      supported

  Validation                          Zod

  API documentation                   OpenAPI / Swagger

  Testing                             Vitest or Jest + Supertest

  Logging                             Pino

  Monitoring                          OpenTelemetry + a hosted error
                                      tracker

  -----------------------------------------------------------------------

Keep the first release as a **modular monolith**. Do not split into
microservices until measured scale, team ownership, or deployment
requirements justify it.

## Core product modules

1.  Identity & student profiles
2.  Discovery & connections
3.  Messaging
4.  Marketplace
5.  Accommodation
6.  Knowledge hub
7.  Notifications
8.  Admin, trust & safety

## Suggested first milestone

Build a thin vertical slice: 1. Register/login and profile setup 2.
Create and browse a knowledge post 3. Search/filter posts with
pagination 4. Send a connection request 5. Add automated tests and API
documentation

This validates the core architecture before adding payments or chat.

## Repository layout

``` text
studentconnect/
  apps/
    web/
    api/
  packages/
    shared/
  docs/
    README.md
    PRODUCT_SPEC.md
    REQUIREMENTS.md
    EXECUTION_PLAN.md
    IMPLEMENTATION_PLAN.md
    ARCHITECTURE.md
    DATA_MODEL.md
    API_CONTRACT.md
    SECURITY_AND_TRUST.md
    AI_WORKFLOW.md
    ROADMAP.md
    OPERATIONS_RUNBOOK.md
    ADRS.md
  infra/
  .env.example
```

## How to use these documents with an AI coding assistant

-   Read `PRODUCT_SPEC.md` and `REQUIREMENTS.md` before implementing
    product behavior or cross-cutting constraints.
-   Read `ARCHITECTURE.md` before changing module boundaries or
    infrastructure.
-   Read `DATA_MODEL.md` before changing schemas or indexes.
-   Read `API_CONTRACT.md` before adding endpoints.
-   Read `SECURITY_AND_TRUST.md` before implementing authentication,
    uploads, messaging, listings, or payments.
-   Read `EXECUTION_PLAN.md` for project scope, system modules, tech
    stack, WBS, semester timeline, milestones, roles, risks, testing
    strategy, and deployment/handover plans.
-   Read and update `IMPLEMENTATION_PLAN.md` to check implemented
    features, pick the next remaining task (`IMP-*`), and log completed
    tasks.
-   Read `ROADMAP.md` to select the next small task.
-   Record significant design decisions in `ADRS.md`.

## Local quick start

1. Install Node.js 22 or newer and Docker Desktop.
2. Copy `.env.example` to `.env` and adjust credentials only when enabling
   providers or S3-compatible storage.
3. Start MongoDB and Redis:

   ```powershell
   npm run infra:up
   ```

4. Start the API and web app in separate terminals:

   ```powershell
   npm run dev:backend
   npm run dev:frontend
   ```

5. Optionally start the background worker:

   ```powershell
   npm run dev:worker
   ```

Open `http://localhost:5173`. The API health endpoint is
`http://localhost:4000/api/v1/health`, and Swagger UI is available at
`http://localhost:4000/api/v1/docs`.

When finished, stop the infrastructure with:

```powershell
npm run infra:down
```

## Verification

Run the complete quality gate before committing:

```powershell
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

AI is optional tooling for building the project, not a runtime feature
of StudentConnect. Keep prompts focused and load only the documents
needed for each task. Ask the assistant to implement one bounded task at
a time, state assumptions, list changed files, add tests, and update
docs when contracts change.

## Project Checklist

### Foundation and developer experience

- [x] npm monorepo with backend and frontend workspaces
- [x] Node.js, Express, TypeScript, and strict configuration
- [x] React, TypeScript, Vite, and React Router frontend
- [x] Zod environment and request validation
- [x] MongoDB/Mongoose persistence
- [x] Redis-backed cache, rate limiting, presence, and queues
- [x] Local development scripts for API, frontend, worker, MongoDB, and Redis
- [x] Docker development infrastructure definition
- [x] Prettier, ESLint, TypeScript, and Vitest quality gates
- [x] 54 automated backend tests passing
- [x] 4 automated frontend tests passing
- [x] Backend and frontend production builds passing
- [ ] Docker Desktop infrastructure started and verified in this local environment

### Identity and profiles

- [x] Registration and login
- [x] Access/refresh token sessions and logout
- [x] Refresh-token rotation and reuse revocation
- [x] CSRF protection for cookie-based refresh/logout
- [x] Email verification
- [x] Password reset
- [x] Profile view and edit
- [x] City and profile privacy controls
- [x] Student verification evidence submission
- [x] Admin verification review
- [x] Personal data export
- [x] Account deletion/anonymization

### Community modules

- [x] Knowledge post creation, editing, filtering, and cursor pagination
- [x] Helpful and bookmark actions
- [x] Comments, comment deletion, reporting, and accepted answers
- [x] Student discovery with privacy filtering
- [x] Connection request send, accept, reject, and cancel lifecycle
- [x] Concurrent duplicate-request protection
- [x] Blocking and unblocking
- [x] Abuse reports and moderation actions
- [x] Immutable audit logs
- [x] Admin moderation and operations dashboard

### Messaging and notifications

- [x] Persistent one-to-one conversations
- [x] Idempotent message delivery
- [x] Cursor pagination and reconnect history
- [x] Read cursors and read-receipt preferences
- [x] Socket.IO authentication and room authorization
- [x] Typing and presence events
- [x] In-app notifications
- [x] Notification deduplication
- [x] BullMQ background worker and failed-job handling
- [x] Retryable transactional email job abstraction

### Marketplace

- [x] Listing creation, search, editing, and archival
- [x] Listing enquiries
- [x] Buyer/seller order history
- [x] Idempotent order creation
- [x] Listing reservation concurrency control
- [x] Order state machine
- [x] Sandbox payment provider
- [x] Razorpay adapter
- [x] Stripe adapter
- [x] Signed webhook handling and duplicate-event protection
- [x] Scheduled and manual reconciliation
- [ ] Live payment-provider sandbox credentials and end-to-end verification

### Accommodation

- [x] Room, shared-room, and roommate-seeker listings
- [x] Search by city, rent, occupancy, and availability
- [x] Geospatial radius search
- [x] Exact-address and raw-coordinate privacy protection
- [x] Owner editing and availability status
- [x] Accommodation enquiries and reporting

### Security and operations

- [x] Helmet security headers and narrow CORS configuration
- [x] HttpOnly refresh cookies and password hashing
- [x] Route authentication and resource authorization
- [x] Centralized error envelopes and request IDs
- [x] Structured Pino logging with secret redaction
- [x] Health and readiness endpoints
- [x] Prometheus-style metrics endpoint
- [x] OpenAPI schema and Swagger UI
- [x] S3-compatible presigned upload support
- [x] Local signed-upload fallback
- [x] Upload MIME, size, extension, and magic-byte validation
- [x] OpenTelemetry hooks
- [x] Sentry hooks
- [ ] Live Redis rate-limit/cache integration verification
- [ ] Live MongoDB/Redis Docker Compose boot verification
- [ ] Live Redis Socket.IO adapter verification across instances
- [ ] Live production Docker image build and container boot drill
- [ ] Live backup and restore drill
- [ ] Live load test against a staging environment
- [ ] Live alert and incident-response drill
- [ ] External managed MongoDB/Redis/object-storage provider setup
- [ ] External Resend or other transactional email provider verification
- [ ] Production secrets and domain/TLS configuration

### Remaining work summary

The application code and local automated verification are complete. The remaining
items are external/staging operations: starting Docker locally, configuring
real providers and secrets, deploying containers, running live backup/restore
and load drills, and verifying Redis, payments, email, storage, telemetry, and
alerts against real infrastructure.
