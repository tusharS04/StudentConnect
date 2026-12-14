# Living Implementation Plan & Progress Tracker — StudentConnect

> **Purpose:** Single source of truth tracking **what is currently implemented**, **what remains (gaps, real provider integrations, and deferred enhancements)**, and **completed task updates**. Update this document whenever a task or milestone is completed.

**Last Updated:** 2026-12-13  
**Current Baseline:** Phases 0–8 + Backend & Frontend Application Completion (`IMP-01`–`IMP-03`, `IMP-05`–`IMP-15`, telemetry/error hooks for `IMP-16`) completed (`53` backend tests passing, `4` frontend tests passing, lint/typecheck/build green). Live external Redis/Docker staging drills remain under `IMP-04` / `IMP-16`.

---

## Status Legend

- `[x]` **Implemented & Verified** — Built, wired, and covered by automated tests.
- `[~]` **Partial / Sandbox-Only** — Core interface/logic exists, but real external provider or UI surface is still pending.
- `[ ]` **Remaining** — Not yet implemented.

---

## 1. Summary of What Is Implemented (Phases 0–8)

| Area | Status | Implemented Capabilities | Key Files |
| :--- | :--- | :--- | :--- |
| **Platform Foundation** | `[x]` | npm workspaces, strict TS, ESLint, Prettier, Zod env validation, Pino log redaction, `AppError`, `requestId`, Mongoose connector, clean builds, CI | [app.ts](../apps/backend/src/app.ts), [env.ts](../apps/backend/src/config/env.ts), [ci.yml](../.github/workflows/ci.yml) |
| **Identity & Profiles** | `[x]` | Register, login, refresh rotation + family reuse revocation, CSRF protection on cookie refresh/logout, logout, email verification, password reset, `GET /me`, `PATCH /me/profile`, privacy preferences, student verification workflow, data export (`POST /me/export`), account deletion/anonymization (`DELETE /me`), `ResendAuthMailer` | [auth.service.ts](../apps/backend/src/modules/auth/auth.service.ts), [users.service.ts](../apps/backend/src/modules/users/users.service.ts) |
| **Knowledge Hub** | `[x]` | Post CRUD (`experience`, `guide`, `question`, `resource`, `opportunity`), `postComments` pagination, accepted answers, comment delete & reporting, helpful/bookmark toggles | [posts.service.ts](../apps/backend/src/modules/posts/posts.service.ts), [posts.models.ts](../apps/backend/src/modules/posts/posts.models.ts) |
| **Discovery & Connections** | `[x]` | `GET /students` with visibility-safe city filter, `connectionRequests` with canonical unique `pairKey`, send/accept/reject/cancel, block enforcement | [connections.service.ts](../apps/backend/src/modules/connections/connections.service.ts), [users.repository.ts](../apps/backend/src/modules/users/users.repository.ts) |
| **Trust, Moderation & Audit** | `[x]` | `POST /reports` (users, posts, comments, accommodation), `GET/POST/DELETE /blocks`, admin `GET /admin/reports`, `PATCH /admin/reports/:id`, `GET/PATCH /admin/verifications`, immutable `auditLogs` | [moderation.service.ts](../apps/backend/src/modules/moderation/moderation.service.ts), [moderation.routes.ts](../apps/backend/src/modules/moderation/moderation.routes.ts) |
| **Notifications & Workers** | `[x]` | In-app `notifications` with unique `dedupeKey`, `failedJobs` dead-letter store, BullMQ/Redis queue + inline fallback, standalone `worker.ts` with 15-min scheduled `payment:reconcile` | [notifications.service.ts](../apps/backend/src/modules/notifications/notifications.service.ts), [worker.ts](../apps/backend/src/workers/worker.ts) |
| **Real-Time Messaging** | `[x]` | 1:1 `conversations` & `messages`, `clientMessageId` idempotency, read cursors (gated by `readReceiptsEnabled`), `afterCursor` reconnect history, Socket.IO JWT auth, room checks, `typing:start`/`typing:stop`, & `presence:update` (gated by `showOnlineStatus`) | [messaging.service.ts](../apps/backend/src/modules/messaging/messaging.service.ts), [socket.ts](../apps/backend/src/infrastructure/socket.ts) |
| **Marketplace & Orders** | `[x]` | Listings CRUD/search/archive/enquiries, idempotent orders, `GET /orders` (`role=buyer\|seller`), atomic reservation, signed webhook verification, admin/scheduled reconcile, Sandbox + Razorpay + Stripe adapters | [marketplace.service.ts](../apps/backend/src/modules/marketplace/marketplace.service.ts), [payments.ts](../apps/backend/src/infrastructure/payments.ts) |
| **Accommodation** | `[x]` | Room/roommate listings (`owner`/`broker`/`roommate_seeker`), indexed city/rent/date & `lat`/`lng`/`radiusKm` 2dsphere geo filters, concealed `exactAddress` & `geo`, enquiries & reporting | [accommodation.service.ts](../apps/backend/src/modules/accommodation/accommodation.service.ts) |
| **Object Storage & Metadata** | `[x]` | `POST /uploads/presign`, S3 SigV4 presigned `PUT` + local signed stub, magic-byte validation, cache-aside `GET /metadata`, OpenAPI `/openapi.json` & Swagger UI `/docs` | [storage.ts](../apps/backend/src/infrastructure/storage.ts), [cache.ts](../apps/backend/src/infrastructure/cache.ts), [openapi.ts](../apps/backend/src/config/openapi.ts) |
| **Observability & Hardening** | `[~]` | `/health`, `/health/ready`, `/metrics`, `RedisRateLimitStore` with fallback, OpenTelemetry (`@opentelemetry/sdk-node`) + Sentry (`@sentry/node`) hooks, Dockerfiles, `docker-compose.prod.yml`, `load-test.mjs`, runbook (live Redis/Docker/staging drills pending) | [telemetry.ts](../apps/backend/src/infrastructure/telemetry.ts), [rateLimit.ts](../apps/backend/src/middleware/rateLimit.ts) |
| **Frontend Web App** | `[x]` | `react-router-dom` navigation & `/auth/refresh` restore, full Profile/Verification/Preferences/Export/Delete, Knowledge Hub edit & comments/accepted-answers, Marketplace edit/archive/order history, Accommodation edit, Blocked users, & Admin Ops dashboard | [App.tsx](../apps/frontend/src/App.tsx), [AdminPanel.tsx](../apps/frontend/src/components/AdminPanel.tsx) |

---

## 2. Remaining Work Plan (Backlog)

### Priority 1 — External Service & Infrastructure Integrations (Required for Real Production)

| Task ID | Task | Status | Details & Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **IMP-01** | **Real Transactional Email Provider** | `[x]` | Implemented `ResendAuthMailer` and `createDefaultAuthMailer()` using Resend HTTP API with 8s timeout and retry-safe error throwing. |
| **IMP-02** | **Live Payment Gateway Adapters (Razorpay / Stripe)** | `[x]` | Implemented `RazorpayPaymentProvider` and `StripePaymentProvider` (timestamped `v1` signature check) + `createDefaultPaymentProvider()` and webhook header routing. |
| **IMP-03** | **Direct Object Storage Uploads (`S3` / R2 / Cloudinary)** | `[x]` | Implemented `S3PresignedStorageAdapter` (AWS SigV4), `LocalSignedUploadAdapter`, `validateFileMagicBytes`, random `private/`/`public/` keys, and `POST /api/v1/uploads/presign`. |
| **IMP-04** | **Redis Distributed Rate Limiting & Live Redis Verification** | `[~]` | Implemented `RedisRateLimitStore` with graceful `MemoryStore` fallback (`rateLimit.ts`); automated live-Redis integration run still pending external Redis/Docker. |
| **IMP-05** | **Scheduled Payment Reconciliation Job** | `[x]` | Added `payment:reconcile` job handler in `jobProcessor.ts` and registered 15-minute BullMQ repeatable schedule in `worker.ts`. |

### Priority 2 — Security, Compliance & Admin Completeness

| Task ID | Task | Status | Details & Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **IMP-06** | **Student Verification Evidence Workflow** | `[x]` | Implemented `POST/GET /api/v1/me/verification` (`private/verification_doc/` key validation, evidence concealment) and admin `GET/PATCH /api/v1/admin/verifications` with `verification_reviewed` audit logs. |
| **IMP-07** | **Account Deletion & Data Export** | `[x]` | Implemented `POST /api/v1/me/export` and `DELETE /api/v1/me` (profile anonymization, soft delete, refresh-session & cookie revocation, immediate token rejection). |
| **IMP-08** | **CSRF Protection for Cookie-Based Refresh/Logout** | `[x]` | Implemented double-submit `sc_csrf_token` cookie + `x-csrf-token` constant-time check on cookie-authenticated `/auth/refresh` and `/auth/logout` (and updated frontend `logout`). |
| **IMP-09** | **Swagger UI & OpenAPI Schema Completeness** | `[x]` | Expanded `openapi.ts` with `components.schemas` + all endpoints and mounted Swagger UI at `/api/v1/docs`. |

### Priority 3 — Frontend UI & UX Completeness

| Task ID | Task | Status | Details & Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **IMP-10** | **Client-Side Routing & Navigation** | `[x]` | Added `BrowserRouter`, `NavLink` section navigation (`/`, `/knowledge`, `/marketplace`, `/accommodation`, `/account`, `/messages`, `/notifications`, `/network`, `/admin`), and silent `/auth/refresh` + `/me` session restore on load. |
| **IMP-11** | **Full Edit/Archive/Order History Views** | `[x]` | Added post editing + comments/accepted-answers (`KnowledgeHub`), listing edit/archive/order history (`MarketplacePanel`), listing edit (`AccommodationPanel`), blocked-users unblock (`DiscoveryAndConnections`), and preferences/verification/export/delete (`ProfilePanel`). |
| **IMP-12** | **Admin Moderation & Ops Dashboard UI** | `[x]` | Built `AdminPanel` covering abuse report resolution/enforcement, student verification approvals, audit logs, dead-letter failed jobs, and `POST /orders/reconcile`. |

### Priority 4 — Product & Operational Enhancements

| Task ID | Task | Status | Details & Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **IMP-13** | **Knowledge Hub Comments & Accepted Answers** | `[x]` | Added `postComments` collection, `GET/POST /posts/:id/comments`, author/question-owner accepted answers, comment delete, and `"comment"` target reporting. |
| **IMP-14** | **Geospatial Radius Search for Accommodation** | `[x]` | Added `lat`, `lng`, `radiusKm` (`$geoWithin` + `$centerSphere`) search on `GET /api/v1/accommodation` using `{ geo: "2dsphere" }` without exposing coordinates. |
| **IMP-15** | **Redis Cache-Aside & Ephemeral Presence** | `[x]` | Added `CacheAdapter` (`RedisCacheAdapter` / `InMemoryCacheAdapter`), cached `GET /api/v1/metadata`, `GET/PATCH /me/preferences`, read-receipt gating, and Socket.IO `typing:*` & `presence:update`. |
| **IMP-16** | **OpenTelemetry SDK, Error Tracker & Staging Drills** | `[~]` | Wired `@opentelemetry/sdk-node` (`OTLPTraceExporter`) + `@sentry/node` in `telemetry.ts`, `errorHandler.ts`, `server.ts`, and `worker.ts` (unit-tested); running live Docker Compose / `mongodump` / load drills on external staging still pending. |

---

## 3. Completed Task Log

| Date | Task / Phase | Summary of Work Completed |
| :--- | :--- | :--- |
| 2026-12-13 | **Phase 0 — Foundation** | Initialized npm workspaces, env validation, Pino logger, error/`requestId` middleware, Mongoose connector, `/api/v1/health`, Vite shell, and CI. |
| 2026-12-13 | **Project Specs & Plans** | Created [REQUIREMENTS.md](./REQUIREMENTS.md) and [EXECUTION_PLAN.md](./EXECUTION_PLAN.md). |
| 2026-12-13 | **Phase 1 — Identity & Profiles** | Implemented auth (`register`, `login`, `refresh`, `logout`, `verify-email`, `forgot-password`, `reset-password`), `studentProfiles` CRUD/visibility, and `AuthPanel`/`ProfilePanel`. |
| 2026-12-13 | **Phase 2 — Knowledge Hub & Moderation** | Implemented `posts` CRUD, cursor pagination, helpful/bookmark toggles, `reports`/`blocks`, and `KnowledgeHub` UI. |
| 2026-12-13 | **Repo Cleanup & Restructuring** | Flattened redundant folders, removed empty scaffold dirs and stale `dist` files, added clean-before-build scripts, modularized frontend panels. |
| 2026-12-13 | **Phase 3 — Discovery & Connections** | Implemented `GET /students` visibility-safe discovery, `connections` canonical `pairKey` lifecycle, concurrency & block tests, and `DiscoveryAndConnections` UI. |
| 2026-12-13 | **Phase 4 — Notifications & Workers** | Implemented `notifications` (`dedupeKey`), `failedJobs`, Redis/BullMQ dispatcher + inline fallback, `worker.ts`, and `NotificationsPanel`. |
| 2026-12-13 | **Phase 5 — Real-Time Messaging** | Implemented `conversations`/`messages`, `clientMessageId` idempotency, `afterCursor` reconnect sync, Socket.IO room auth & Redis adapter, and `MessagingPanel`. |
| 2026-12-13 | **Phase 6 — Marketplace & Orders** | Implemented listings, enquiries, idempotent orders, `SandboxPaymentProvider` HMAC webhooks, admin order reconciliation, and `MarketplacePanel`. |
| 2026-12-13 | **Phase 7 — Accommodation** | Implemented room/roommate listings, compound search filters, `exactAddress`/`geo` privacy boundaries, enquiries, and `AccommodationPanel`. |
| 2026-12-13 | **Phase 8 — Production Hardening** | Added `/health/ready`, `/metrics`, admin report review & `auditLogs`, Dockerfiles, `docker-compose.prod.yml`, `load-test.mjs`, and `OPERATIONS_RUNBOOK.md`. |
| 2026-12-13 | **Living Implementation Plan** | Created `IMPLEMENTATION_PLAN.md` capturing implemented baseline, remaining `IMP-01`–`IMP-16` tasks, and update workflow. |
| 2026-12-13 | **`IMP-01`..`IMP-05` Integrations** | Implemented `ResendAuthMailer`, `RazorpayPaymentProvider` & `StripePaymentProvider`, S3 SigV4 presigned uploads (`/uploads/presign`), `RedisRateLimitStore` with `MemoryStore` fallback, and 15-min scheduled `payment:reconcile` job (`45` backend tests passing). |
| 2026-12-13 | **Backend Completion (`IMP-06`..`IMP-09`, `IMP-13`..`IMP-15`, `GET /orders`)** | Completed student verification & admin review workflow, data export & account deletion, CSRF double-submit protection, Swagger UI (`/api/v1/docs`) + OpenAPI schemas, Knowledge Hub `postComments` & accepted answers, accommodation `lat`/`lng`/`radiusKm` geo search, `GET /api/v1/orders` buyer/seller listing, Redis cache-aside `/metadata`, privacy preferences, & Socket.IO presence/typing (`52` backend tests + `3` frontend tests passing). |
| 2026-12-13 | **Frontend & Telemetry Completion (`IMP-10`..`IMP-12`, `IMP-16` SDK)** | Implemented `react-router-dom` routing & `/auth/refresh` restore, full user edit/archive/order-history/verification/preferences/export/delete/comments/unblock UI, `AdminPanel` ops dashboard, and `@opentelemetry/sdk-node` + `@sentry/node` telemetry hooks (`53` backend tests + `4` frontend tests passing, lint/typecheck/build green). |
