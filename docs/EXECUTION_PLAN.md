# Project Execution Plan — StudentConnect

This document defines the end-to-end execution plan for **StudentConnect**, covering all 13 planning areas from problem definition through semester scheduling, WBS, and final deployment/handover. It aligns with [README.md](../README.md), [PRODUCT_SPEC.md](./PRODUCT_SPEC.md), [REQUIREMENTS.md](./REQUIREMENTS.md), [ARCHITECTURE.md](./ARCHITECTURE.md), [DATA_MODEL.md](./DATA_MODEL.md), [API_CONTRACT.md](./API_CONTRACT.md), [SECURITY_AND_TRUST.md](./SECURITY_AND_TRUST.md), and [ROADMAP.md](./ROADMAP.md).

---

## 1. Problem Statement

Students arriving at a new campus or city—and continuing students navigating daily campus life—lack a unified, trustworthy platform for practical student needs. Today, peer discovery, study/career knowledge sharing, buying or selling pre-owned essentials, and finding safe accommodation or compatible roommates are fragmented across unverified chat groups, generic social networks, and classified boards.

Those existing channels suffer from three core issues:
1. **Low trust and safety gaps:** Anonymous listings, unclear verification, weak moderation, and exposed personal contact/address details create scam and privacy risks.
2. **Attention-driven noise:** Engagement-maximizing social feeds prioritize popularity and follower counts over campus, course, year, city, and availability relevance.
3. **Unreliable transactions:** Informal marketplace exchanges lack clear order state tracking, payment verification, and dispute paths.

**StudentConnect** addresses this by delivering a utility-first student community platform optimized for trust, relevance, and meaningful outcomes—while serving as a disciplined modular-monolith engineering project covering REST APIs, MongoDB data modeling, caching, background jobs, real-time messaging, and idempotent payment workflows.

---

## 2. Stakeholder Analysis

| Stakeholder | Role / Relationship | Primary Needs & Interests | Key Concerns | Engagement & Communication |
| :--- | :--- | :--- | :--- | :--- |
| **Incoming & Relocating Students** | End users | Find peers, local campus/city guides, safe accommodation, and roommates quickly | Scams, broker misrepresentation, exact address privacy, spam | Clear listing labels (`room`, `shared_room`, `looking_for_roommate`), privacy controls, report/block flows |
| **Current & Senior Students** | End users / Contributors | Share resources/guides, mentor juniors, buy/sell pre-owned items reliably | Low-signal spam, payment/pickup uncertainty, unwanted DMs | Topic/institution filtering, helpful/bookmark actions, connection gating & block controls |
| **Campus Communities & Verified Reps** | Trusted campus contributors | Share verified opportunities, events, and resources with relevant cohorts | Impersonation, unmoderated misinformation | Verification status workflow (`verificationStatus`), moderation policies |
| **Platform Administrators & Moderators** | Internal operations | Review flagged users/content, enforce safety policies, resolve disputes | Lack of auditability, repeat abuse, slow triage | Moderation queue, status controls (`pending`/`visible`/`hidden`/`removed`), immutable audit logs |
| **Engineering Team** | Builders & Maintainers | Clean domain boundaries, testable vertical slices, maintainable codebase | Scope creep, concurrency bugs, fragile deployments | Modular monolith ([ADR-001](./ADRS.md)), weekly engineering loop, automated CI gate |
| **External Infrastructure & Service Providers** | MongoDB, Redis, Object Storage, Email, Payment Gateway | Reliable API integration, webhook compliance, safe credential usage | Webhook signature mismatches, rate limits, secret leaks | Signed webhook verification, bounded retries with backoff, secret management |

---

## 3. Project Scope

### 3.1 In-Scope — MVP (Phases 0–4)
Establish core identity, trust, domain boundaries, query patterns, and asynchronous processing before introducing chat or payments:
- **Phase 0 (Foundation — Completed):** Monorepo workspaces (`apps/backend`, `apps/frontend`), TypeScript, ESLint/Prettier, Zod env validation, Pino structured logging, centralized error & `requestId` handling, Mongoose setup, `/api/v1/health`, initial Vite/React shell, and CI pipeline.
- **Phase 1 (Identity & Profiles):** Registration, login, refresh/logout, email verification, password reset, student profile CRUD, field-level visibility controls, and private verification status tracking.
- **Phase 2 (Knowledge Hub):** Create/edit/list/filter/search posts (`experience`, `guide`, `question`, `resource`, `opportunity`) with cursor pagination, helpful/bookmark actions, and content reporting.
- **Phase 3 (Discovery & Connections):** Filtered student discovery, connection request lifecycle (`send`, `accept`, `reject`, `cancel`), canonical pair uniqueness, and user blocking.
- **Phase 4 (Notifications & Background Jobs):** In-app notification persistence with deduplication (`dedupeKey`) and BullMQ worker processing verification/reset/connection emails with retries.

### 3.2 In-Scope — Post-MVP & Hardening (Phases 5–8)
- **Phase 5 (Real-Time Messaging):** 1:1 persisted conversations, Socket.IO real-time delivery (`message:new`, `message:read`, `conversation:updated`), Redis pub/sub readiness, unread/read cursors, and reconnect recovery.
- **Phase 6 (Marketplace & Orders):** Item listings, search/filters, buyer-seller enquiries, idempotent order creation, order state machine, signed payment webhooks, and stale payment reconciliation.
- **Phase 7 (Accommodation):** Room/roommate listings, indexed city/rent/availability filters, privacy boundaries for exact addresses, enquiries, and scam reporting.
- **Phase 8 (Production Hardening):** Staging/production deployment, OpenTelemetry observability, error tracking, alerts, load testing, backup/restore drills, and security review.

### 3.3 Out of Scope (Explicitly Deferred)
Per [ROADMAP.md](./ROADMAP.md) and [PRODUCT_SPEC.md](./PRODUCT_SPEC.md):
- Microservices, Kubernetes, Kafka, multi-region deployments
- Elasticsearch/OpenSearch (start with MongoDB indexes and text search)
- GraphQL APIs
- Group chat, voice/video calls, escrow/shipping logistics
- Runtime AI/LLM features or complex ML recommendation engines
- Popularity leaderboards or follower-count vanity metrics

---

## 4. Functional and Non-Functional Requirements

The complete requirement specification with IDs, priorities, and acceptance criteria is maintained in [REQUIREMENTS.md](./REQUIREMENTS.md).

### 4.1 Functional Requirements Summary
- **Platform Core (`FR-001`–`FR-002`):** Health reporting (`ok`/`degraded`), consistent response/error envelopes, and `X-Request-Id` correlation.
- **Identity & Profiles (`FR-101`–`FR-107`):** Secure auth lifecycle, hashed tokens, profile CRUD, explicit visibility controls, and private verification evidence.
- **Knowledge Hub (`FR-201`–`FR-204`):** Ownership-checked post CRUD, deterministic cursor-paginated feed, moderation visibility, and helpful/bookmark toggles.
- **Discovery & Connections (`FR-301`–`FR-304`):** Multi-attribute student search, atomic connection state transitions, canonical `pairKey` duplicate prevention.
- **Trust & Moderation (`FR-401`–`FR-403`):** User blocking, entity reporting, and audited admin moderation actions.
- **Notifications & Workers (`FR-501`–`FR-503`):** Deduplicated in-app notifications and retry-safe BullMQ email jobs.
- **Messaging (`FR-601`–`FR-603`):** 1:1 conversations, idempotent message persistence, room-authorized Socket.IO events, and reconnect sync.
- **Marketplace (`FR-701`–`FR-703`):** Minor-unit pricing, idempotent orders, server-side signed webhook verification, and payment reconciliation.
- **Accommodation (`FR-801`–`FR-803`):** Typed room/roommate listings, indexed search filters, concealed private addresses, and enquiry controls.

### 4.2 Non-Functional Requirements Summary
- **Security & Privacy (`NFR-001`–`NFR-008`):** Default-deny authorization, Argon2id/bcrypt hashing, strict Zod validation, Helmet/CORS/cookie CSRF protections, per-route rate limits, log redaction, signed direct object-storage uploads, integer minor-unit money.
- **Performance & Scalability (`NFR-101`–`NFR-104`):** Max page size 50 with cursor pagination, compound MongoDB indexes verified via `explain("executionStats")`, safe Redis cache-aside with short TTLs, stateless horizontal API design.
- **Reliability (`NFR-201`–`NFR-203`):** Core durable workflows survive Redis outages ([ADR-003](./ADRS.md)), idempotent mutations/webhooks, graceful `SIGINT`/`SIGTERM` shutdown.
- **Observability (`NFR-301`–`NFR-302`):** Structured Pino JSON logs with `requestId`, dependency health checks, Phase 8 tracing and alerting.
- **Maintainability & UX (`NFR-401`–`NFR-405`):** Strict module isolation ([ADR-001](./ADRS.md)), route/service/repository layering, green CI gate, OpenAPI documentation, accessible responsive UI.

---

## 5. System Modules

StudentConnect follows a **modular monolith** architecture ([ARCHITECTURE.md](./ARCHITECTURE.md), [ADR-001](./ADRS.md)). Each domain module owns its schemas, services, and repositories and avoids importing another module's persistence models directly.

### 5.1 Backend Domain Modules (`apps/backend/src/modules/`)

| Module | Core Responsibilities | Primary Collections / Entities | Phase |
| :--- | :--- | :--- | :--- |
| **`health`** | Service & database readiness reporting (`/api/v1/health`) | None (inspects Mongoose state) | Phase 0 |
| **`auth`** | Registration, login, token/session rotation, logout, email verification, password reset | `users`, verification/reset tokens, refresh sessions | Phase 1 |
| **`users`** | Student profile CRUD, visibility filtering, verification status management, peer discovery queries | `studentProfiles` | Phase 1 / 3 |
| **`posts`** | Knowledge hub post creation, editing, cursor-paginated filtering, helpful/bookmark actions, reporting/blocks | `knowledgePosts`, `reports`, `blocks` | Phase 2 |
| **`connections`** | Connection request lifecycle (`send`, `accept`, `reject`, `cancel`), canonical `pairKey` enforcement, block gating | `connectionRequests`, `blocks` | Phase 3 |
| **`notifications`** | In-app notification persistence, `dedupeKey` deduplication, read state, worker dispatch | `notifications` | Phase 4 |
| **`messaging`** | 1:1 conversation creation/lookup, message persistence, idempotency, read cursors, Socket.IO room authorization | `conversations`, `messages` | Phase 5 |
| **`marketplace`** | Item listings, search/archive, idempotent order creation, order state machine, signed webhook handling | `listings`, `orders` | Phase 6 |
| **`accommodation`** | Room/roommate listings, privacy-bounded search filters, enquiries, scam reporting | `accommodationListings` | Phase 7 |

### 5.2 Shared Platform, Infrastructure & Frontend Layers
- **Cross-Cutting Middleware (`apps/backend/src/middleware/` & `src/shared/`):** `requestId`, `requestLogger`, Zod `validateRequest`, centralized `errorHandler`, `AppError` hierarchy, response envelope helpers, rate limiting, and auth/role guards.
- **Infrastructure (`apps/backend/src/infrastructure/` & `src/workers/`):** Mongoose DB connector, Redis client, BullMQ queues & worker entry, S3-compatible storage adapter, transactional email adapter, and payment provider adapter.
- **Web Client (`apps/frontend/src/`):** React + TypeScript SPA organized by feature views (Auth/Profile, Knowledge Feed, Peer Discovery & Connections, Notifications, Chat, Marketplace, Accommodation).

---

## 6. Technology Stack and Resource Plan

### 6.1 Technology Stack

| Layer | Technology Choice | Current / Target Status | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite | Configured (Phase 0) | Single-page student web application |
| **Backend API** | Node.js (>=22), Express 4, TypeScript | Configured (Phase 0) | Modular monolith REST API server |
| **Database** | MongoDB + Mongoose 8 | Configured (Phase 0) | Durable system of record ([ADR-002](./ADRS.md)) |
| **Validation** | Zod | Configured (Phase 0) | Runtime env & API boundary validation |
| **Logging** | Pino | Configured (Phase 0) | Structured JSON logging with redaction |
| **Testing & Quality** | Vitest, Supertest, React Testing Library, ESLint, Prettier | Configured (Phase 0) | Unit, API integration, UI tests, lint, formatting |
| **CI/CD** | GitHub Actions ([ci.yml](../.github/workflows/ci.yml)) | Configured (Phase 0) | Automated lint, typecheck, test, build gate |
| **Cache & Queues** | Redis + BullMQ | Planned (Phase 4) | Rate limiting, cache-aside, presence, async jobs |
| **Real-Time** | Socket.IO + Redis Adapter | Planned (Phase 5) | Live message delivery and read events |
| **Object Storage** | S3-compatible storage (or Cloudinary prototype) | Planned (Phase 1–2) | Avatars, post attachments, listing photos, private verification docs |
| **Transactional Email** | Resend / SendGrid / AWS SES | Planned (Phase 4) | Verification, password reset, critical alerts |
| **Payments** | Razorpay (India) / Stripe | Planned (Phase 6) | Order checkout & signed webhook verification |
| **API Docs & Monitoring** | OpenAPI / Swagger; OpenTelemetry + Error Tracker | Planned (Phase 1 / 8) | API contracts, tracing, metrics, alerting |

### 6.2 Resource Plan (Human, Local Dev & Infrastructure)
- **Human Resources:** Assumes a small academic/learning team of **1–4 contributors** (or a solo developer rotating through the roles in Section 9), dedicating consistent weekly sprint hours across a 16-week semester.
- **Local Development Environment:**
  - Developer workstation with Node.js >= 22, Git, and code editor.
  - Docker + [docker-compose.yml](../docker-compose.yml) (MongoDB 7 + Redis 7) or cloud free-tier MongoDB Atlas / Redis for local testing when Docker is unavailable.
  - Ephemeral/in-memory MongoDB (`mongodb-memory-server`) for isolated automated integration tests from Phase 1 onward.
- **Staging & Production Cloud Resources (Free / Low-Cost Tier for Semester Deployment):**
  - Static frontend hosting (e.g., Vercel / Cloudflare Pages / Netlify).
  - Node.js runtime host for API + separate Worker process (e.g., Render / Railway / Fly.io).
  - Managed MongoDB (e.g., MongoDB Atlas) with automated snapshots.
  - Managed Redis (e.g., Upstash / Redis Cloud).
  - S3-compatible bucket (e.g., Cloudflare R2 / AWS S3 / Cloudinary) + sandbox accounts for Email and Payment Gateway.

---

## 7. Work Breakdown Structure (WBS)

```text
StudentConnect (1.0 - 8.0)
├── 1.0 Foundation & DevOps (Phase 0 — Done)
│   ├── 1.1 Monorepo npm workspaces, TypeScript, ESLint, Prettier
│   ├── 1.2 Zod env config, Pino logger, AppError & requestId middleware
│   ├── 1.3 Mongoose connector, /api/v1/health endpoint, Vite/React shell
│   └── 1.4 Unit/API tests & GitHub Actions CI pipeline
├── 2.0 Identity, Auth & Student Profiles (Phase 1)
│   ├── 2.1 User & StudentProfile schemas + unique indexes
│   ├── 2.2 Auth endpoints (register, login, refresh, logout, verify, reset)
│   ├── 2.3 Auth middleware, password hashing, token rotation & rate limits
│   ├── 2.4 Profile CRUD, visibility DTO mapper & frontend auth/profile UI
│   └── 2.5 OpenAPI baseline + auth/ownership integration tests
├── 3.0 Knowledge Hub & Trust Controls (Phase 2)
│   ├── 3.1 KnowledgePost, Report & Block schemas + compound indexes
│   ├── 3.2 Post CRUD, cursor pagination, topic/institution filters
│   ├── 3.3 Helpful/bookmark toggles, report & block endpoints
│   └── 3.4 Frontend Knowledge Hub feed/editor + authz/pagination tests
├── 4.0 Peer Discovery & Connections (Phase 3)
│   ├── 4.1 Student discovery filters & privacy-aware search DTOs
│   ├── 4.2 ConnectionRequest schema with canonical pairKey unique index
│   ├── 4.3 Send/accept/reject/cancel workflows & block enforcement
│   └── 4.4 Frontend discovery/connections UI + concurrency tests
├── 5.0 Notifications & Background Workers (Phase 4)
│   ├── 5.1 Redis & BullMQ queue/worker process setup
│   ├── 5.2 Notification schema with dedupeKey & in-app endpoints
│   ├── 5.3 Email provider adapter (verification, reset, connection alerts)
│   └── 5.4 Retry/backoff, dead-letter handling & idempotency tests
├── 6.0 Real-Time Messaging (Phase 5)
│   ├── 6.1 Conversation & Message schemas + idempotent clientMessageId index
│   ├── 6.2 REST conversation/message history & read-cursor endpoints
│   ├── 6.3 Socket.IO auth, room authorization & Redis adapter
│   └── 6.4 Frontend chat UI, reconnect sync & socket auth tests
├── 7.0 Marketplace & Accommodation (Phases 6–7)
│   ├── 7.1 Marketplace listings CRUD, search & archive
│   ├── 7.2 Orders state machine, idempotencyKey & signed payment webhooks
│   ├── 7.3 Stale payment reconciliation job
│   ├── 7.4 Accommodation/roommate listings, privacy DTOs & enquiries
│   └── 7.5 Frontend Marketplace/Accommodation UI + webhook/privacy tests
└── 8.0 Production Hardening, Testing & Handover (Phase 8)
    ├── 8.1 Staging & production deployment + secrets management
    ├── 8.2 OpenTelemetry, error tracking & alerting setup
    ├── 8.3 Load testing, explain() index audit & security review
    └── 8.4 Backup/restore drill, runbooks & final project handover
```

---

## 8. Semester Timeline with Milestones

> **Timeline Assumption:** Structured around a standard **16-week academic semester** (8 two-week iterations). Phase 0 (`M0`) is already completed at project start.

| Weeks | Iteration | Focus Area | Milestone & Exit Criteria |
| :--- | :--- | :--- | :--- |
| **Week 1** | Sprint 0 | Foundation & Tooling | **M0: Foundation (Done)** — Reproducible workspace, health check, lint/typecheck/test/build CI green |
| **Weeks 2–3** | Sprint 1 | Identity, Auth & Profiles | **M1: Identity & Profiles (Done)** — Auth flows, profile CRUD, visibility rules, OpenAPI baseline, auth/authz tests pass |
| **Weeks 4–5** | Sprint 2 | Knowledge Hub & Trust Basics | **M2: Knowledge Hub (Done)** — Post CRUD, cursor pagination (max 50), helpful/bookmark, report/block, index/authz tests pass |
| **Weeks 6–7** | Sprint 3 | Peer Discovery & Connections | **M3: Discovery & Connections (Done)** — Student search filters, connection lifecycle, canonical `pairKey` concurrency tests pass |
| **Weeks 8–9** | Sprint 4 | Background Jobs & Notifications | **M4: Async Jobs & Notifications (Done)** — BullMQ worker, deduplicated notifications, email adapter, retry-safe job tests pass *(MVP Complete)* |
| **Weeks 10–11** | Sprint 5 | Real-Time Messaging | **M5: Real-Time Messaging (Done)** — 1:1 persisted chat, Socket.IO room auth, read cursor, reconnect history tests pass |
| **Weeks 12–13** | Sprint 6 | Marketplace & Payments | **M6: Marketplace & Orders (Done)** — Listings, idempotent orders, signed webhooks, reconciliation job, duplicate-webhook tests pass |
| **Week 14** | Sprint 7 | Accommodation & Roommates | **M7: Accommodation (Done)** — Room/roommate listings, indexed filters, concealed exact addresses, enquiries & scam reporting |
| **Weeks 15–16** | Sprint 8 | Hardening, Deployment & Handover | **M8: Production Launch & Handover (Done)** — Docker/nginx configs, readiness & metrics, admin audit logs, load benchmark, runbook & security review |

---

## 9. Team Roles & Responsibilities

> **Team Sizing Note:** For a solo developer or 2-person team, one person holds multiple roles below; each role still represents a required review checkpoint per milestone.

| Role | Primary Responsibilities | Key Milestone Ownership |
| :--- | :--- | :--- |
| **Product / Project Lead** | Prioritizes backlog per [ROADMAP.md](./ROADMAP.md), defines acceptance criteria & edge cases, enforces MVP/deferred scope boundaries | All milestones (scope & acceptance sign-off) |
| **Backend Engineer(s)** | Designs MongoDB schemas/indexes, implements modular-monolith services/repositories, Zod validation, BullMQ workers, Socket.IO, and payment webhooks | M0–M7 backend modules, API contracts, OpenAPI specs |
| **Frontend Engineer(s)** | Builds React + TypeScript UI flows, client state/API integration, Socket.IO client sync, responsive & accessible views | M0–M7 web UI, client validation, component tests |
| **QA & Security Reviewer** | Audits authorization boundaries, input validation, race conditions, rate limits, and payment idempotency using [AI_WORKFLOW.md](./AI_WORKFLOW.md) | Authorization/failure-path test coverage across M1–M8 |
| **DevOps / Release Owner** | Maintains CI/CD ([ci.yml](../.github/workflows/ci.yml)), Docker/environment configs, managed DB/Redis/storage provisioning, observability, and backup/restore drills | M0 CI, M4 worker deployment, M8 hardening & handover |

### Weekly Engineering Loop (Per Feature Slice)
1. Select one small user-visible capability from [ROADMAP.md](./ROADMAP.md).
2. Write acceptance criteria and failure/edge cases.
3. Design endpoints, schemas, and compound indexes.
4. Implement route -> service -> repository logic and Zod validation.
5. Add unit and integration tests (success, validation, auth/ownership failure paths).
6. Verify structured logging without sensitive data leaks.
7. Update [API_CONTRACT.md](./API_CONTRACT.md), OpenAPI spec, and [ADRS.md](./ADRS.md) when contracts or decisions change.

---

## 10. Risk Management Plan

| Risk ID | Risk Description | Likelihood | Impact | Mitigation Strategy | Contingency / Trigger Response |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **R-01** | **Broken authorization / IDOR** (editing another user's profile/listing or reading private messages) | Medium | High | Default-deny middleware; explicit ownership/participant checks in every service; mandatory `401`/`403` integration tests | Block release on missing authz tests; audit affected DTOs and revoke compromised sessions |
| **R-02** | **Duplicate connection requests or messages under concurrency** | Medium | Medium | Enforce canonical `pairKey` unique index (`connectionRequests`), `{ senderId, clientMessageId }` unique index (`messages`), and `idempotencyKey` (`orders`) | Handle MongoDB duplicate-key (`E11000`) errors gracefully by returning existing/idempotent result |
| **R-03** | **Payment webhook spoofing, replay, or out-of-order events** | Medium | High | Verify provider cryptographic signatures; store processed provider event IDs idempotently; never trust client redirects; run reconciliation job | Pause checkout transitions, run manual/automated reconciliation against payment provider API |
| **R-04** | **Privacy leak of exact accommodation addresses or verification docs** | Medium | High | Omit exact address fields from public listing DTOs; store verification evidence in private bucket with short-lived access only | Immediately hide affected listings/objects, rotate signed URLs, purge cached responses |
| **R-05** | **Slow queries / collection scans as data grows** | Medium | Medium | Design compound indexes alongside every list endpoint; cap page size at 50; inspect `explain("executionStats")` before merging | Add targeted compound index or tighten filter requirements; inspect slow query logs |
| **R-06** | **Redis outage breaking core user flows** | Low | Medium | Keep MongoDB as system of record ([ADR-003](./ADRS.md)); wrap Redis cache/presence reads with graceful fallback | Degrade cache/typing indicators while keeping auth, posts, orders, and message persistence operational |
| **R-07** | **Scope creep & premature distributed complexity** | High | Medium | Follow strict MVP vs. deferred boundaries in [ROADMAP.md](./ROADMAP.md) and [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) | Reject non-milestone infrastructure (microservices, Kafka, K8s) unless justified by measured bottleneck |
| **R-08** | **Spam, scam listings, or harassment** | Medium | High | Rate-limit auth, messages, enquiries, and reports; provide user block and report flows from MVP; log admin moderation actions | Suspend offending accounts, hide reported content (`moderationStatus = hidden`), tighten rate limits |

---

## 11. Testing Strategy

Testing follows the definition of done in [AI_WORKFLOW.md](./AI_WORKFLOW.md): code is only complete when acceptance criteria, authorization checks, and failure paths are verified.

### 11.1 Test Levels & Tooling

| Test Level | Tools | Scope & Expectations |
| :--- | :--- | :--- |
| **Static Analysis & Formatting** | Prettier, ESLint, TypeScript (`tsc --noEmit`) | Run on every workspace via `npm run format:check`, `npm run lint`, `npm run typecheck` |
| **Unit Tests** | Vitest | Env parsing (`parseEnv`), validation schemas, state machine transitions (connections, orders), DTO mappers, cursor encode/decode helpers |
| **Backend API & Integration Tests** | Vitest + Supertest (+ MongoDB test instance / `mongodb-memory-server` from Phase 1) | Full Express middleware chain (`requestId`, Zod validation, auth, authorization `401`/`403`, rate limits, error envelopes), DB unique index enforcement, webhook idempotency |
| **Frontend Component & UI Tests** | Vitest + React Testing Library + jsdom | Form validation, API loading/error states, accessibility roles/labels, conditional visibility rendering |
| **Real-Time & Worker Tests (Phases 4–5)** | Vitest + Socket.IO client / BullMQ job runner | Unauthorized room rejection, reconnect message sync, job retry/backoff and deduplication |
| **Query Plan & Load Verification (Phases 2–8)** | MongoDB `explain("executionStats")`, load testing tool (e.g., k6/Autocannon in Phase 8) | Verify zero unintended collection scans on feed/search endpoints; measure p95 latency and error rates under target concurrency |

### 11.2 Continuous Integration Gate
Defined in [.github/workflows/ci.yml](../.github/workflows/ci.yml), running on pushes and pull requests to `main`:
1. `npm ci`
2. `npm run lint`
3. `npm run typecheck`
4. `npm test`
5. `npm run build`

---

## 12. Documentation Plan

### 12.1 Existing Living Documentation
| Document | Purpose | Update Trigger |
| :--- | :--- | :--- |
| [README.md](../README.md) | Project blueprint, stack overview, quick navigation | Stack or top-level layout changes |
| [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) | Product vision, principles, MVP scope, success metrics | Scope or product behavior changes |
| [REQUIREMENTS.md](./REQUIREMENTS.md) | Traceable `FR-*` and `NFR-*` specifications | New features or non-functional constraints |
| [EXECUTION_PLAN.md](./EXECUTION_PLAN.md) | Project execution, WBS, timeline, roles, risks, testing, handover | Milestone re-baselining or governance updates |
| [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) | Living status of implemented modules vs. remaining `IMP-*` backlog | Every completed task or milestone |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Modular monolith boundaries, request lifecycle, scaling path | Infrastructure or module boundary changes |
| [DATA_MODEL.md](./DATA_MODEL.md) | MongoDB collections, schema shapes, compound indexes | Schema or index changes |
| [API_CONTRACT.md](./API_CONTRACT.md) | REST endpoints, response/error envelopes, socket events | Endpoint additions or contract changes |
| [SECURITY_AND_TRUST.md](./SECURITY_AND_TRUST.md) | Auth, authorization, uploads, payments, privacy controls | Security policy or threat model updates |
| [ROADMAP.md](./ROADMAP.md) | Phase 0–8 vertical slice plan and exit criteria | Phase completion or priority adjustments |
| [OPERATIONS_RUNBOOK.md](./OPERATIONS_RUNBOOK.md) | Production deployment, alerts, backup/restore, load test & incident runbook | Deployment or operational procedure updates |
| [ADRS.md](./ADRS.md) | Architecture Decision Records | Consequential technical trade-offs |
| [AI_WORKFLOW.md](./AI_WORKFLOW.md) | Bounded task workflow, review checklist, definition of done | Engineering workflow improvements |

### 12.2 Phase-Triggered Documentation Additions
- **Phase 1+:** Generate and maintain **OpenAPI / Swagger** specification alongside REST endpoints.
- **Phase 4+:** Document BullMQ job payloads, retry policies, and dead-letter handling runbook.
- **Phase 8:** Create **Operations & Deployment Runbook** (env var reference, rollback steps, backup/restore test log, incident escalation checklist).

---

## 13. Final Deployment & Handover Plan

### 13.1 Target Deployment Topology (Stage 1 -> Stage 2/3)
Per [ARCHITECTURE.md](./ARCHITECTURE.md):
- **Frontend (`apps/frontend`):** Static Vite production bundle (`dist/`) served via CDN / static host with `VITE_API_BASE_URL` pointing to the API domain.
- **API Process (`apps/backend`):** Stateless Node.js Express + Socket.IO server (`npm run build && npm run start`).
- **Background Worker Process:** Separate Node.js process running from the same backend codebase (`workers/`) consuming BullMQ queues (from Phase 4).
- **Managed Data & External Services:**
  - Managed MongoDB (with automated backups and point-in-time recovery)
  - Managed Redis (rate limiting, cache, BullMQ, Socket.IO adapter)
  - S3-compatible private/public object storage buckets
  - Transactional email provider (Resend / SendGrid / AWS SES)
  - Payment provider (Razorpay / Stripe) with production webhook secrets

### 13.2 Environment Promotion & Pre-Launch Checklist
1. **Local -> Staging -> Production** using separated credentials and secrets stored in environment/secret manager (never committed to Git).
2. Confirm startup validation passes in `NODE_ENV=production` (non-default `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` >= 32 chars, valid `MONGODB_URI`, strict `CORS_ORIGIN`).
3. Run database index creation/verification and check `GET /api/v1/health` returns `status: "ok"` and `database: "connected"`.
4. Verify HTTPS/TLS termination, `Secure` + `HttpOnly` + `SameSite` cookies, rate limits, and webhook signature verification in staging.
5. Complete Phase 8 load test and **MongoDB backup + restore drill** on staging before production cutover.

### 13.3 Handover Package & Post-Launch Operations
At project handover (end of semester / Phase 8):
- **Code & CI/CD:** Clean `main` branch with passing [ci.yml](../.github/workflows/ci.yml) checks and tagged release version.
- **Documentation & API Specs:** Up-to-date [docs/](./), OpenAPI spec, and ADR log ([ADRS.md](./ADRS.md)).
- **Operational Readiness:**
  - Configured error tracking, OpenTelemetry metrics/traces, and alerts on 5xx spikes, DB connectivity, and dead-letter queue growth.
  - Documented procedures for rotating JWT/webhook secrets, moderating flagged content, reconciling stale pending payments, and executing database restores.
- **Post-Launch Verification:** Monitor [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) outcome metrics (profile completion rate, connection acceptance rate, post/listing discovery utility, report resolution time) rather than vanity engagement counts.
