# API Contract (Initial REST Shape)

Base path: `/api/v1`. Use JSON. Validate request bodies, query
parameters and path IDs. Return consistent errors and request IDs.

## Response conventions

Success:

``` json
{ "data": {}, "meta": { "requestId": "..." } }
```

Paginated:

``` json
{
  "data": [],
  "page": { "nextCursor": "opaque-cursor", "hasMore": true },
  "meta": { "requestId": "..." }
}
```

Error:

``` json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": []
  },
  "meta": { "requestId": "..." }
}
```

Never expose stack traces, password hashes, internal provider secrets or
sensitive moderation data.

## Authentication and profiles

  Method   Endpoint                  Purpose
  -------- ------------------------- -----------------------
  POST     `/auth/register`          Create account
  POST     `/auth/login`             Authenticate
  POST     `/auth/refresh`           Refresh session/token
  POST     `/auth/logout`            Revoke session
  POST     `/auth/verify-email`      Verify email token
  POST     `/auth/forgot-password`   Start reset
  POST     `/auth/reset-password`    Complete reset
  GET      `/me`                     Current user/profile
  PATCH    `/me/profile`             Update own profile

Prefer secure, HttpOnly, SameSite cookies for browser sessions where
appropriate. If using JWTs, define rotation, expiry, revocation and
XSS/CSRF strategy explicitly.

## Discovery and connections

  Method   Endpoint                             Purpose
  -------- ------------------------------------ ----------------------------
  GET      `/students`                          Filtered student discovery
  POST     `/connections/requests`              Send request
  GET      `/connections/requests/incoming`     Incoming requests
  GET      `/connections/requests/outgoing`     Outgoing requests
  POST     `/connections/requests/:id/accept`   Accept
  POST     `/connections/requests/:id/reject`   Reject
  DELETE   `/connections/requests/:id`          Cancel own pending request
  GET      `/connections`                       Accepted connections

## Messaging

  Method   Endpoint                        Purpose
  -------- ------------------------------- -------------------------------------
  GET      `/conversations`                Current user's conversations
  POST     `/conversations`                Create/find authorized conversation
  GET      `/conversations/:id/messages`   Cursor-paginated history
  POST     `/conversations/:id/messages`   Persist/send message
  POST     `/conversations/:id/read`       Update read cursor

Socket events are transport events, not a substitute for API
authorization: - `message:new` - `message:read` - `conversation:updated`

Authenticate the socket connection and authorize room membership
server-side.

## Marketplace

  Method   Endpoint                        Purpose
  -------- ------------------------------- -----------------------------------
  POST     `/listings`                     Create listing
  GET      `/listings`                     Search/filter/cursor pagination
  GET      `/listings/:id`                 Listing detail
  PATCH    `/listings/:id`                 Edit own listing
  POST     `/listings/:id/archive`         Archive own listing
  POST     `/orders`                       Create order with idempotency key
  GET      `/orders/:id`                   View authorized order
  POST     `/payments/webhook/:provider`   Verify provider webhook

## Accommodation

  Method   Endpoint                         Purpose
  -------- -------------------------------- ------------------------
  POST     `/accommodation`                 Create listing
  GET      `/accommodation`                 Search/filter listings
  GET      `/accommodation/:id`             Listing detail
  PATCH    `/accommodation/:id`             Edit own listing
  POST     `/accommodation/:id/enquiries`   Send enquiry

## Knowledge hub

  Method   Endpoint                Purpose
  -------- ----------------------- --------------------------------
  POST     `/posts`                Create post
  GET      `/posts`                Filtered cursor-paginated feed
  GET      `/posts/:id`            Post detail
  PATCH    `/posts/:id`            Edit own post
  POST     `/posts/:id/helpful`    Mark helpful
  POST     `/posts/:id/bookmark`   Save post
  POST     `/reports`              Report content or user
  POST     `/blocks`               Block user

## API implementation rules

-   Use Zod schemas at the boundary.
-   Authenticate first, then authorize resource ownership/participation.
-   Use a service layer for business rules and repositories for
    persistence.
-   Return only DTOs; never serialize raw database documents blindly.
-   Apply per-route rate limits, especially auth, messaging, search and
    reports.
-   Set maximum page sizes and validate cursors.
-   Use idempotency keys for payment/order creation and webhook
    processing.
-   Document every endpoint in OpenAPI and add integration tests for
    authorization failures.
