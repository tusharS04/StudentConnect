# Operations, Deployment & Hardening Runbook

This runbook documents production deployment, observability, alerting, backup/restore drills, load testing, incident response, and security verification for **StudentConnect** (Phase 8).

---

## 1. Deployment Topology & Environments

- **Staging / Production Stack:** Defined in [docker-compose.prod.yml](../docker-compose.prod.yml), [apps/backend/Dockerfile](../apps/backend/Dockerfile), and [apps/frontend/Dockerfile](../apps/frontend/Dockerfile).
- **Processes:**
  - `api`: Express REST + Socket.IO server (`node apps/backend/dist/server.js`)
  - `worker`: Separate BullMQ background worker (`node apps/backend/dist/workers/worker.js`)
  - `web`: Nginx serving the static Vite bundle and proxying `/api/` and `/socket.io/`
- **Required Production Secrets (never commit to Git):**
  - `MONGODB_URI`
  - `REDIS_URL`
  - `CORS_ORIGIN`
  - `JWT_ACCESS_SECRET` (>= 32 chars, non-default)
  - `JWT_REFRESH_SECRET` (>= 32 chars, non-default)
  - `PAYMENT_WEBHOOK_SECRET` (>= 16 chars, non-default)

In `NODE_ENV=production`, startup fails fast if `JWT_*` or `PAYMENT_WEBHOOK_SECRET` use dev defaults or if MongoDB is unreachable.

---

## 2. Observability, Health & Alerting

### Health Probes
- **Liveness:** `GET /api/v1/health` — returns service uptime and dependency status.
- **Readiness:** `GET /api/v1/health/ready` — returns `200 OK` only when MongoDB is connected, and `503 Service Unavailable` when disconnected.

### Metrics
- **Endpoint:** `GET /api/v1/metrics`
  - Default (`text/plain; version=0.0.4`): Prometheus/OpenMetrics counters and latency histogram (`studentconnect_http_requests_total`, `studentconnect_http_server_errors_total`, `studentconnect_http_request_duration_ms_bucket`).
  - `Accept: application/json`: JSON operational snapshot (`totalRequests`, `totalServerErrors`, `avgDurationMs`, `memoryRssBytes`, per-route counts).

### Recommended Alert Thresholds
| Alert | Condition | Action |
| :--- | :--- | :--- |
| **API Down / Unready** | `/api/v1/health/ready` returns non-200 for > 1 minute | Check `api` container logs and MongoDB connectivity |
| **5xx Error Spike** | `studentconnect_http_server_errors_total` > 1% over 5 minutes | Inspect Pino JSON logs by `requestId` |
| **Dead-Letter Queue Growth** | `GET /api/v1/notifications/failed-jobs?status=failed` increasing | Inspect `errorMessage` and email/external provider status |
| **Stale Pending Orders** | Orders stuck in `payment_pending` > 15 mins | Trigger `POST /api/v1/orders/reconcile` (admin) |

---

## 3. Backup & Restore Procedure

### Daily Automated Backup (MongoDB)
```bash
mongodump --uri="$MONGODB_URI" --archive="backups/studentconnect-$(date +%F).gz" --gzip
```

### Restore & Verification Drill (Run on Staging Before Release)
1. Take a fresh `mongodump` archive from staging/source database.
2. Restore into an isolated target database:
   ```bash
   mongorestore --uri="$STAGING_RESTORE_URI" --archive="backups/studentconnect-YYYY-MM-DD.gz" --gzip --drop
   ```
3. Run index verification (`syncIndexes` / `getIndexes()`) and verify document counts across `users`, `studentProfiles`, `knowledgePosts`, `connectionRequests`, `conversations`, `messages`, `orders`, and `accommodationListings`.
4. Probe `/api/v1/health/ready` and execute read/write smoke queries.

---

## 4. Load Testing

Run the built-in load benchmark against a running instance:

```bash
node scripts/load-test.mjs --url http://localhost:4000/api/v1/health --requests 500 --concurrency 25
```

Target baseline for Phase 8 sign-off on local/staging:
- `serverErrors`: `0`
- `networkErrors`: `0`
- `p95Ms`: `< 200ms` for health and indexed feed endpoints

---

## 5. Incident Response & Security Checklist

1. **Suspected Token / Secret Exposure:** Rotate `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, or `PAYMENT_WEBHOOK_SECRET`, restart `api`/`worker`, and revoke active `refreshSessions`.
2. **Abuse / Scam Spike:** Review flagged items via `GET /api/v1/admin/reports`, enforce via `PATCH /api/v1/admin/reports/:id` (`hide`, `remove`, or `suspend_user`), and verify immutable entries in `GET /api/v1/admin/audit-logs`.
3. **Security Review Summary:**
   - Passwords hashed with bcrypt; reset/verification/refresh tokens stored SHA-256 hashed with TTL expiry.
   - Default-deny JWT auth middleware; resource ownership & participant checks enforced server-side.
   - Strict Zod validation (`.strict()`) rejecting unknown fields; `rawBody` HMAC-SHA256 verification on payment webhooks; private `exactAddress` & `geo` omitted publicly on accommodation endpoints.
   - Helmet security headers, `x-powered-by` disabled, narrow CORS, per-route rate limits, and Pino log redaction for tokens/passwords.
