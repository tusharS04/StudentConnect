# Functional and Non-Functional Requirements

This document defines the detailed Functional Requirements (`FR-*`) and Non-Functional Requirements (`NFR-*`) for **StudentConnect**, derived from [PRODUCT_SPEC.md](./PRODUCT_SPEC.md), [ARCHITECTURE.md](./ARCHITECTURE.md), [DATA_MODEL.md](./DATA_MODEL.md), [API_CONTRACT.md](./API_CONTRACT.md), [SECURITY_AND_TRUST.md](./SECURITY_AND_TRUST.md), and [ROADMAP.md](./ROADMAP.md).

## Scope & Priority Legend

- **MVP (Phases 0–4):** Foundation, Identity & Profiles, Knowledge Hub, Discovery & Connections, Notifications & Background Jobs, Trust & Safety basics.
- **Post-MVP (Phases 5–8):** Real-Time Messaging, Marketplace & Payments, Accommodation, Production Hardening.

---

## 1. User Roles & Actors

| Actor | Description |
| :--- | :--- |
| **Unauthenticated Visitor** | Can register, log in, request password reset, verify email, and check public API health. |
| **Student** | Authenticated user with a student profile who can discover peers, connect, post knowledge resources, message connections, and create/enquire on listings. |
| **Admin / Moderator** | Privileged user authorized to review abuse reports, update moderation statuses, and inspect audit trails. |
| **Background Worker** | Asynchronous BullMQ worker process handling emails, notifications, and retryable tasks. |
| **Payment Provider (External)** | External payment gateway sending signed webhooks for order state transitions. |

---

## 2. Functional Requirements

### 2.1 Foundation & Platform Core (Phase 0)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-001** | **Health & Readiness Reporting** | MVP | `GET /api/v1/health` returns standardized JSON envelope (`data`, `meta.requestId`) with service status (`ok` when DB connected, `degraded` otherwise), database state, uptime, and timestamp. |
| **FR-002** | **Request Tracing & Envelope Consistency** | MVP | Every API response includes an `X-Request-Id` header and `meta.requestId` field; errors return `{ error: { code, message, details }, meta: { requestId } }`. |

### 2.2 Identity, Authentication & Student Profiles (Phase 1)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-101** | **Account Registration** | MVP | Visitors can register via `POST /api/v1/auth/register` with normalized unique email and strong password. Passwords are hashed (Argon2id or bcrypt); duplicate emails return `409 Conflict` without leaking sensitive fields. |
| **FR-102** | **Authentication & Session Management** | MVP | Users can log in (`POST /api/v1/auth/login`), refresh credentials (`POST /api/v1/auth/refresh`), and log out (`POST /api/v1/auth/logout`) with token/session rotation and revocation. Invalid credentials return generic errors to prevent account enumeration. |
| **FR-103** | **Email Verification** | MVP | Users receive a verification token on registration and can confirm ownership via `POST /api/v1/auth/verify-email`. Tokens are stored hashed and expire after a bounded TTL. |
| **FR-104** | **Password Reset** | MVP | Users can initiate reset (`POST /api/v1/auth/forgot-password`) and complete it (`POST /api/v1/auth/reset-password`). Forgot-password always returns a generic response regardless of whether the email exists. |
| **FR-105** | **Student Profile CRUD** | MVP | Authenticated students can view (`GET /api/v1/me`) and update (`PATCH /api/v1/me/profile`) display name, institution, course, study year, city, interests, bio, and avatar key. |
| **FR-106** | **Profile Visibility Controls** | MVP | Students can configure field visibility (e.g., `city`: `public` \| `connections` \| `private`), enforced server-side in profile DTOs. |
| **FR-107** | **Student Verification Status** | MVP | Profiles track `verificationStatus` (`unverified` \| `pending` \| `verified` \| `rejected`). Uploaded verification evidence is stored privately and never exposed in public DTOs. |

### 2.3 Knowledge Hub (Phase 2)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-201** | **Create & Edit Knowledge Posts** | MVP | Students can create (`POST /api/v1/posts`) and edit their own posts (`PATCH /api/v1/posts/:id`) with type (`experience`, `guide`, `question`, `resource`, `opportunity`), title, body, topic tags, optional institution, and attachment keys. Non-owners receive `403 Forbidden`. |
| **FR-202** | **Browse, Filter & Paginate Posts** | MVP | `GET /api/v1/posts` supports filtering by topic tags, type, institution, and text query, sorted deterministically (`createdAt DESC, _id DESC`) using cursor pagination (`nextCursor`, `hasMore`) with bounded page size (max 50). |
| **FR-203** | **Post Detail & Moderation Filtering** | MVP | `GET /api/v1/posts/:id` returns post DTOs only when `moderationStatus` is `visible` (or to authorized admins/authors as permitted). |
| **FR-204** | **Helpful & Bookmark Actions** | MVP | Students can toggle/mark posts as helpful (`POST /api/v1/posts/:id/helpful`) and bookmark posts (`POST /api/v1/posts/:id/bookmark`) without duplicate counting; no follower counts or popularity leaderboards are exposed. |

### 2.4 Discovery & Connections (Phase 3)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-301** | **Student Discovery Search** | MVP | Authenticated students can search peers (`GET /api/v1/students`) filtered by institution, course, study year, city (respecting visibility rules), and interests with bounded pagination. |
| **FR-302** | **Connection Request Lifecycle** | MVP | Students can send (`POST /api/v1/connections/requests`), list incoming/outgoing (`GET /api/v1/connections/requests/incoming`, `/outgoing`), accept (`/accept`), reject (`/reject`), and cancel own pending requests (`DELETE /api/v1/connections/requests/:id`). |
| **FR-303** | **Canonical Pair Uniqueness** | MVP | Concurrent or duplicate requests between the same pair of users are prevented via a canonical `pairKey` unique index. |
| **FR-304** | **Accepted Connections List** | MVP | `GET /api/v1/connections` lists accepted connections for the authenticated user, respecting block boundaries. |

### 2.5 Trust, Safety & Moderation (MVP Foundation + Ongoing)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-401** | **User Blocking** | MVP | Students can block another user (`POST /api/v1/blocks`), stored with unique `{ blockerId, blockedId }`. Blocked users cannot send connection requests, view restricted details, or message the blocker. |
| **FR-402** | **Content & User Reporting** | MVP | Students can report posts, listings, messages, or users (`POST /api/v1/reports`) with target type, target ID, reason, and evidence references. |
| **FR-403** | **Admin Moderation & Audit Trail** | MVP | Admins can review reported entities, transition moderation status (`pending`, `visible`, `hidden`, `removed`), or suspend accounts; all admin actions write immutable audit records. |

### 2.6 Notifications & Background Jobs (Phase 4)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-501** | **In-App Notifications** | MVP | Persistent notification records are created for connection requests, accepted connections, messages, listing enquiries, and order updates, indexed by `{ recipientId, readAt, createdAt }`. |
| **FR-502** | **Notification Deduplication** | MVP | Repeated triggers for the same logical event do not create duplicate notifications, enforced via unique `dedupeKey`. |
| **FR-503** | **Asynchronous Email Delivery** | MVP | Transactional emails (verification, password reset, important account/order alerts) are enqueued to BullMQ and processed asynchronously by the background worker with exponential backoff retries. |

### 2.7 Real-Time Messaging (Phase 5)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-601** | **One-to-One Conversations** | Post-MVP | Authorized users can list (`GET /api/v1/conversations`) and create/find (`POST /api/v1/conversations`) 1:1 conversations unless a block exists between participants. |
| **FR-602** | **Durable Message Persistence & History** | Post-MVP | Messages sent via `POST /api/v1/conversations/:id/messages` are persisted in MongoDB with idempotency (`{ senderId, clientMessageId }`) and retrieved via cursor pagination (`GET /api/v1/conversations/:id/messages`). |
| **FR-603** | **Real-Time Socket Delivery & Read Cursors** | Post-MVP | Socket.IO delivers `message:new`, `message:read`, and `conversation:updated` events to authenticated, room-authorized participants; `POST /api/v1/conversations/:id/read` updates read state. Reconnecting clients recover missed messages from MongoDB. |

### 2.8 Marketplace & Orders (Phase 6)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-701** | **Marketplace Listing CRUD** | Post-MVP | Sellers can create (`POST /api/v1/listings`), search/filter (`GET /api/v1/listings`), view (`GET /api/v1/listings/:id`), edit (`PATCH /api/v1/listings/:id`), and archive (`POST /api/v1/listings/:id/archive`) listings. Prices are stored as integer minor units (`priceMinor` + `currency`). |
| **FR-702** | **Order Creation with Idempotency** | Post-MVP | Buyers can create orders (`POST /api/v1/orders`) with a unique `idempotencyKey`. Orders initialize in `created` / `payment_pending` and enforce valid state machine transitions (`created -> payment_pending -> paid -> fulfilment_pending -> completed`, plus `cancelled`, `failed`, `refunded`). |
| **FR-703** | **Signed Payment Webhooks & Reconciliation** | Post-MVP | `POST /api/v1/payments/webhook/:provider` verifies cryptographic webhook signatures, records provider event IDs idempotently, and transitions orders server-side. Client redirects never mark an order paid. |

### 2.9 Accommodation & Roommate Discovery (Phase 7)

| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-801** | **Accommodation Listing Management** | Post-MVP | Users can create (`POST /api/v1/accommodation`), search/filter (`GET /api/v1/accommodation`), view (`GET /api/v1/accommodation/:id`), and edit (`PATCH /api/v1/accommodation/:id`) listings labeled `room`, `shared_room`, or `looking_for_roommate`, with rent/deposit in minor units. |
| **FR-802** | **Accommodation Search & Privacy Boundaries** | Post-MVP | Search supports city, budget (`rentMinor`), availability (`availableFrom`), and occupancy using compound indexes. Exact private street addresses are omitted from public listing responses. |
| **FR-803** | **Accommodation Enquiries** | Post-MVP | Authenticated students can send enquiries (`POST /api/v1/accommodation/:id/enquiries`) with rate limiting and block checks. |

---

## 3. Non-Functional Requirements

### 3.1 Security & Privacy

| ID | Category | Requirement | Verification / Standard |
| :--- | :--- | :--- | :--- |
| **NFR-001** | **Default-Deny Authorization** | Every protected endpoint must authenticate first and explicitly verify resource ownership, conversation participation, or admin role server-side. | Integration tests covering `401` and `403` failure paths on every protected route. |
| **NFR-002** | **Credential & Secret Hygiene** | Passwords hashed with Argon2id or bcrypt; reset/verification tokens stored hashed; secrets injected via environment variables and validated at startup (`production` rejects dev/short JWT secrets). | Automated startup env tests and code/config review. |
| **NFR-003** | **Input Validation & Injection Prevention** | All request bodies, path params, and query params validated at the API boundary with Zod schemas (rejecting unexpected fields where practical); no raw query construction from untrusted input. | Zod validation middleware tests; static review of repository queries. |
| **NFR-004** | **HTTP & Cookie Security** | Helmet security headers, narrow CORS origin allowlist, `1mb` JSON body limit, and `HttpOnly`, `Secure`, `SameSite` cookies with CSRF strategy for browser sessions. | HTTP header assertions and auth cookie tests. |
| **NFR-005** | **Abuse & Rate Limiting** | Per-route rate limits enforced on authentication, messaging, search, enquiries, and reporting endpoints. | Rate-limit middleware integration tests returning `429 RATE_LIMITED`. |
| **NFR-006** | **Log Redaction & Error Safety** | Structured logs redact `authorization`, `cookie`, `password`, `passwordHash`, and tokens. API responses never leak stack traces, password hashes, or provider secrets. | Logger configuration tests and error handler response assertions. |
| **NFR-007** | **Safe File Uploads** | Media uploads go directly to S3-compatible object storage via short-lived signed URLs; MIME type, extension, size, and file magic bytes are validated; random storage keys are generated; verification docs remain in private storage. | Upload validation unit tests and storage policy checks. |
| **NFR-008** | **Financial Data Integrity** | Monetary amounts stored strictly as integer minor units (`priceMinor`, `rentMinor`, `amountMinor`) — never floating-point. Card numbers/CVV are never stored. | Schema definitions and payment integration tests. |

### 3.2 Performance & Scalability

| ID | Category | Requirement | Verification / Standard |
| :--- | :--- | :--- | :--- |
| **NFR-101** | **Bounded Cursor Pagination** | Feed, listing, and message endpoints enforce a maximum page size (e.g., 50) and use deterministic cursor pagination (`createdAt DESC, _id DESC`) rather than unbounded offset scans. | API query validation and pagination integration tests. |
| **NFR-102** | **Indexed Query Execution** | Every list/filter endpoint must be backed by a compound MongoDB index matching equality filters followed by sort/range fields; avoid collection scans and large in-memory sorts. | `explain("executionStats")` review for list queries. |
| **NFR-103** | **Caching Discipline** | Cache-aside in Redis with short TTLs and explicit write invalidation is used only for tolerably stale data (e.g., institution metadata, popular suggestions). Authorization decisions and payment state are never cached as authoritative. | Cache-miss fallback tests and architecture review. |
| **NFR-104** | **Horizontal Readiness** | Express API remains stateless so multiple instances can scale behind a load balancer using Redis for rate limits, queues, and the Socket.IO Redis adapter without re-architecting. | Architecture compliance with [ARCHITECTURE.md](./ARCHITECTURE.md). |

### 3.3 Reliability & Fault Tolerance

| ID | Category | Requirement | Verification / Standard |
| :--- | :--- | :--- | :--- |
| **NFR-201** | **Graceful Degradation on Redis Outage** | Redis is not the system of record ([ADR-003](./ADRS.md)); if Redis is unavailable, core durable MongoDB operations continue while cache/presence degrade gracefully. | Integration/fault-injection checks with Redis unavailable. |
| **NFR-202** | **Idempotent Mutations & Retries** | Message sends, order creation, webhook handling, and BullMQ jobs are idempotent and retry-safe using bounded exponential backoff with jitter and dead-letter visibility for exhausted jobs. | Duplicate webhook/request and retry unit/integration tests. |
| **NFR-203** | **Graceful Shutdown** | API and worker processes handle `SIGINT`/`SIGTERM` by closing HTTP listeners, draining active jobs/requests, and disconnecting MongoDB cleanly. | Process shutdown handling in `server.ts`. |

### 3.4 Observability & Operability

| ID | Category | Requirement | Verification / Standard |
| :--- | :--- | :--- | :--- |
| **NFR-301** | **Structured Logging & Correlation** | All request completions and operational errors are emitted as structured JSON logs via Pino containing `requestId`, `method`, `path`, `statusCode`, and `durationMs`. | Request logger middleware tests and log schema checks. |
| **NFR-302** | **Health & Metrics Readiness** | Health endpoint exposes dependency readiness (`database` status); Phase 8 adds OpenTelemetry tracing, error tracking, metrics, alerts, and tested backup/restore procedures. | `GET /api/v1/health` tests and Phase 8 runbooks. |

### 3.5 Maintainability, Quality & Accessibility

| ID | Category | Requirement | Verification / Standard |
| :--- | :--- | :--- | :--- |
| **NFR-401** | **Modular Monolith Boundaries** | Backend domain modules (`auth`, `users`, `posts`, `connections`, `messaging`, `marketplace`, `accommodation`, `notifications`) own their models and persistence; cross-module communication uses explicit service interfaces or events ([ADR-001](./ADRS.md)). | Code review and module directory boundaries. |
| **NFR-402** | **Layered Separation** | Route handlers handle HTTP transport only; business rules live in services; persistence queries live in repositories. No business logic in Mongoose hooks. | Code review of route/service/repository layers. |
| **NFR-403** | **Automated CI Gate** | Every push/PR runs formatting, ESLint, strict TypeScript typechecking, unit/integration tests, and production builds for both backend and frontend via [ci.yml](../.github/workflows/ci.yml). | CI pipeline green on all checks. |
| **NFR-404** | **API Documentation** | Every REST endpoint added from Phase 1 onward must be documented in OpenAPI/Swagger alongside [API_CONTRACT.md](./API_CONTRACT.md). | OpenAPI schema validation and doc updates per PR. |
| **NFR-405** | **Frontend Accessibility & Responsiveness** | Web UI follows semantic HTML, keyboard navigation, accessible ARIA landmarks/roles, and responsive layouts across desktop and mobile viewports. | React Testing Library accessibility queries and responsive UI checks. |
