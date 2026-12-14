export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "StudentConnect API",
    version: "1.0.0",
    description: "StudentConnect modular monolith REST API (Phases 0–8)",
  },
  servers: [
    {
      url: "/api/v1",
      description: "API v1 base path",
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
      refreshCookie: {
        type: "apiKey",
        in: "cookie",
        name: "sc_refresh_token",
      },
      csrfHeader: {
        type: "apiKey",
        in: "header",
        name: "x-csrf-token",
        description: "Must match sc_csrf_token cookie on cookie-authenticated refresh/logout calls",
      },
    },
    schemas: {
      ErrorEnvelope: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              details: { type: "array", items: { type: "object" } },
            },
            required: ["code", "message"],
          },
          meta: {
            type: "object",
            properties: { requestId: { type: "string" } },
          },
        },
      },
      PageMeta: {
        type: "object",
        properties: {
          nextCursor: { type: ["string", "null"] },
          hasMore: { type: "boolean" },
        },
      },
      UserPreferences: {
        type: "object",
        properties: {
          showOnlineStatus: { type: "boolean" },
          readReceiptsEnabled: { type: "boolean" },
          emailNotificationsEnabled: { type: "boolean" },
        },
      },
      PostComment: {
        type: "object",
        properties: {
          id: { type: "string" },
          postId: { type: "string" },
          authorId: { type: "string" },
          authorDisplayName: { type: ["string", "null"] },
          body: { type: "string" },
          isAccepted: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      Order: {
        type: "object",
        properties: {
          id: { type: "string" },
          listingId: { type: "string" },
          buyerId: { type: "string" },
          sellerId: { type: "string" },
          amountMinor: { type: "integer" },
          currency: { type: "string", enum: ["INR", "USD"] },
          status: { type: "string" },
          providerOrderId: { type: ["string", "null"] },
          createdAt: { type: "string", format: "date-time" },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        summary: "Service and database liveness check",
        tags: ["Health"],
        responses: {
          "200": { description: "Health report envelope" },
        },
      },
    },
    "/health/ready": {
      get: {
        summary: "Service readiness check (503 when database disconnected)",
        tags: ["Health"],
        responses: {
          "200": { description: "Ready" },
          "503": { description: "Degraded / unready" },
        },
      },
    },
    "/metrics": {
      get: {
        summary: "Prometheus or JSON operational metrics",
        tags: ["Observability"],
        responses: { "200": { description: "Metrics payload" } },
      },
    },
    "/metadata": {
      get: {
        summary: "Cached static platform metadata (enums, upload purposes, limits)",
        tags: ["Metadata"],
        responses: { "200": { description: "Platform metadata envelope" } },
      },
    },
    "/docs": {
      get: {
        summary: "Interactive Swagger UI documentation",
        tags: ["Observability"],
        responses: { "200": { description: "Swagger UI HTML" } },
      },
    },
    "/auth/register": {
      post: {
        summary: "Create student account and initial profile",
        tags: ["Auth"],
        responses: {
          "201": { description: "Account created with access token and profile" },
          "400": { description: "Validation error" },
          "409": { description: "Duplicate email conflict" },
        },
      },
    },
    "/auth/login": {
      post: {
        summary: "Authenticate with email and password",
        tags: ["Auth"],
        responses: {
          "200": { description: "Authenticated session" },
          "401": { description: "Invalid credentials" },
        },
      },
    },
    "/auth/refresh": {
      post: {
        summary: "Rotate refresh token and issue new access token",
        tags: ["Auth"],
        responses: {
          "200": { description: "Rotated session tokens" },
          "401": { description: "Missing, invalid, expired, or revoked refresh token" },
        },
      },
    },
    "/auth/logout": {
      post: {
        summary: "Revoke active refresh session",
        tags: ["Auth"],
        responses: {
          "200": { description: "Session revoked" },
        },
      },
    },
    "/auth/verify-email": {
      post: {
        summary: "Confirm account email using verification token",
        tags: ["Auth"],
        responses: {
          "200": { description: "Email verified" },
          "400": { description: "Invalid or expired token" },
        },
      },
    },
    "/auth/forgot-password": {
      post: {
        summary: "Start password reset flow",
        tags: ["Auth"],
        responses: {
          "200": { description: "Generic acknowledgement to avoid account enumeration" },
        },
      },
    },
    "/auth/reset-password": {
      post: {
        summary: "Complete password reset and revoke active sessions",
        tags: ["Auth"],
        responses: {
          "200": { description: "Password reset completed" },
          "400": { description: "Invalid or expired token" },
        },
      },
    },
    "/me": {
      get: {
        summary: "Get authenticated user summary and profile",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Current user and student profile" },
          "401": { description: "Unauthorized" },
        },
      },
      delete: {
        summary: "Delete account, anonymize public profile, and revoke active sessions",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Account deleted and anonymized" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/me/preferences": {
      get: {
        summary: "Get privacy and notification preferences",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "User preferences" } },
      },
      patch: {
        summary: "Update privacy and notification preferences",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Updated preferences" } },
      },
    },
    "/me/verification": {
      get: {
        summary: "Get current student verification status (without private evidence key)",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Verification status" } },
      },
      post: {
        summary: "Submit or resubmit institutional verification evidence",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Verification submission created" } },
      },
    },
    "/me/export": {
      post: {
        summary: "Generate a JSON export of personal account and profile data",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Personal data export bundle" } },
      },
    },
    "/me/profile": {
      patch: {
        summary: "Update authenticated student profile",
        tags: ["Profile"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Updated student profile" },
          "400": { description: "Validation error" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/students": {
      get: {
        summary: "Filtered student discovery with visibility and block boundaries",
        tags: ["Discovery"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated student profiles" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/connections": {
      get: {
        summary: "List accepted connections",
        tags: ["Connections"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated accepted connections" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/connections/requests": {
      post: {
        summary: "Send a connection request",
        tags: ["Connections"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Connection request created" },
          "403": { description: "Blocked user interaction rejected" },
          "409": { description: "Duplicate or active request/connection conflict" },
        },
      },
    },
    "/connections/requests/incoming": {
      get: {
        summary: "List pending incoming connection requests",
        tags: ["Connections"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated incoming requests" } },
      },
    },
    "/connections/requests/outgoing": {
      get: {
        summary: "List pending outgoing connection requests",
        tags: ["Connections"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated outgoing requests" } },
      },
    },
    "/connections/requests/{id}/accept": {
      post: {
        summary: "Accept a pending incoming connection request",
        tags: ["Connections"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Request accepted" },
          "403": { description: "Only recipient may accept" },
        },
      },
    },
    "/connections/requests/{id}/reject": {
      post: {
        summary: "Reject a pending incoming connection request",
        tags: ["Connections"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Request rejected" },
          "403": { description: "Only recipient may reject" },
        },
      },
    },
    "/connections/requests/{id}": {
      delete: {
        summary: "Cancel own pending outgoing connection request",
        tags: ["Connections"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Request cancelled" },
          "403": { description: "Only requester may cancel" },
        },
      },
    },
    "/posts": {
      get: {
        summary: "List and filter Knowledge Hub posts with cursor pagination",
        tags: ["Knowledge Hub"],
        responses: {
          "200": { description: "Paginated posts list" },
          "400": { description: "Invalid query or pagination cursor" },
        },
      },
      post: {
        summary: "Create a Knowledge Hub post",
        tags: ["Knowledge Hub"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Post created" },
          "400": { description: "Validation error" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/posts/{id}": {
      get: {
        summary: "Get Knowledge Hub post detail",
        tags: ["Knowledge Hub"],
        responses: {
          "200": { description: "Post detail" },
          "404": { description: "Post not found" },
        },
      },
      patch: {
        summary: "Edit own Knowledge Hub post",
        tags: ["Knowledge Hub"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Updated post" },
          "401": { description: "Unauthorized" },
          "403": { description: "Forbidden (not post author)" },
          "404": { description: "Post not found" },
        },
      },
    },
    "/posts/{id}/helpful": {
      post: {
        summary: "Toggle helpful mark on a post",
        tags: ["Knowledge Hub"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Updated helpful state and count" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/posts/{id}/bookmark": {
      post: {
        summary: "Toggle bookmark on a post",
        tags: ["Knowledge Hub"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Updated bookmark state" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/posts/{id}/comments": {
      get: {
        summary: "List comments on a Knowledge Hub post with cursor pagination",
        tags: ["Knowledge Hub"],
        responses: { "200": { description: "Paginated post comments" } },
      },
      post: {
        summary: "Create a comment on a Knowledge Hub post",
        tags: ["Knowledge Hub"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Comment created" },
          "403": { description: "Blocked user interaction rejected" },
        },
      },
    },
    "/posts/{id}/comments/{commentId}": {
      delete: {
        summary: "Delete own Knowledge Hub post comment",
        tags: ["Knowledge Hub"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Comment deleted" },
          "403": { description: "Forbidden (not comment author)" },
        },
      },
    },
    "/posts/{id}/comments/{commentId}/accept": {
      post: {
        summary: "Mark a comment as accepted answer (question author only)",
        tags: ["Knowledge Hub"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Accepted comment updated" },
          "403": { description: "Forbidden (not question author)" },
        },
      },
    },
    "/reports": {
      post: {
        summary: "Report content or a user for moderation review",
        tags: ["Moderation"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Report recorded" },
          "400": { description: "Validation error" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/blocks": {
      get: {
        summary: "List users blocked by the current user",
        tags: ["Moderation"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Blocked user list" },
          "401": { description: "Unauthorized" },
        },
      },
      post: {
        summary: "Block another user",
        tags: ["Moderation"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "User blocked" },
          "400": { description: "Validation error" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/blocks/{blockedUserId}": {
      delete: {
        summary: "Unblock a user",
        tags: ["Moderation"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "User unblocked" },
          "401": { description: "Unauthorized" },
          "404": { description: "Block relationship not found" },
        },
      },
    },
    "/notifications": {
      get: {
        summary: "List current user notifications with unread count and cursor pagination",
        tags: ["Notifications"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated notifications" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    "/notifications/read-all": {
      post: {
        summary: "Mark all unread notifications as read",
        tags: ["Notifications"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Notifications marked read" } },
      },
    },
    "/notifications/{id}/read": {
      post: {
        summary: "Mark a single notification as read",
        tags: ["Notifications"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Notification marked read" },
          "403": { description: "Forbidden (not recipient)" },
          "404": { description: "Notification not found" },
        },
      },
    },
    "/notifications/failed-jobs": {
      get: {
        summary: "List dead-lettered background jobs (admin only)",
        tags: ["Notifications"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated failed job records" },
          "403": { description: "Admin access required" },
        },
      },
    },
    "/conversations": {
      get: {
        summary: "List current user's 1:1 conversations",
        tags: ["Messaging"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated conversations with unread counts" } },
      },
      post: {
        summary: "Create or retrieve an authorized 1:1 conversation",
        tags: ["Messaging"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Conversation ready" },
          "403": { description: "Blocked user interaction rejected" },
        },
      },
    },
    "/conversations/{id}/messages": {
      get: {
        summary: "Get paginated message history or missed messages since afterCursor",
        tags: ["Messaging"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated messages" },
          "403": { description: "Forbidden (not participant)" },
        },
      },
      post: {
        summary: "Persist and broadcast a message idempotently",
        tags: ["Messaging"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Message persisted and emitted" },
          "200": { description: "Idempotent duplicate clientMessageId returned" },
          "403": { description: "Forbidden or blocked" },
        },
      },
    },
    "/conversations/{id}/read": {
      post: {
        summary: "Update participant read cursor",
        tags: ["Messaging"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Read cursor updated" },
          "403": { description: "Forbidden (not participant)" },
        },
      },
    },
    "/listings": {
      get: {
        summary: "Search and filter marketplace listings with cursor pagination",
        tags: ["Marketplace"],
        responses: { "200": { description: "Paginated active listings" } },
      },
      post: {
        summary: "Create a marketplace listing",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Listing created" } },
      },
    },
    "/listings/{id}": {
      get: {
        summary: "Get marketplace listing detail",
        tags: ["Marketplace"],
        responses: { "200": { description: "Listing detail" } },
      },
      patch: {
        summary: "Edit own marketplace listing",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Updated listing" },
          "403": { description: "Forbidden (not seller)" },
        },
      },
    },
    "/listings/{id}/archive": {
      post: {
        summary: "Archive own marketplace listing",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Listing archived" } },
      },
    },
    "/listings/{id}/enquiries": {
      post: {
        summary: "Send an enquiry on an active listing",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Enquiry recorded" } },
      },
    },
    "/orders": {
      get: {
        summary: "List authenticated user's orders as buyer or seller",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated orders list" },
          "401": { description: "Unauthorized" },
        },
      },
      post: {
        summary: "Create an order with idempotency key and reserve listing",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Order created in payment_pending state" },
          "200": { description: "Idempotent existing order returned" },
          "409": { description: "Listing unavailable" },
        },
      },
    },
    "/orders/{id}": {
      get: {
        summary: "View an order (buyer, seller, or admin only)",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Order detail" },
          "403": { description: "Forbidden" },
        },
      },
    },
    "/orders/reconcile": {
      post: {
        summary: "Reconcile stale payment_pending orders with payment provider (admin only)",
        tags: ["Marketplace"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Reconciliation summary" },
          "403": { description: "Admin access required" },
        },
      },
    },
    "/payments/webhook/{provider}": {
      post: {
        summary: "Verify signed payment provider webhook and transition order idempotently",
        tags: ["Payments"],
        responses: {
          "200": { description: "Webhook processed or deduplicated" },
          "401": { description: "Invalid webhook signature" },
        },
      },
    },
    "/accommodation": {
      get: {
        summary: "Search and filter accommodation & roommate listings (private addresses omitted)",
        tags: ["Accommodation"],
        responses: { "200": { description: "Paginated active accommodation listings" } },
      },
      post: {
        summary: "Create a room or roommate listing",
        tags: ["Accommodation"],
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Accommodation listing created" } },
      },
    },
    "/accommodation/{id}": {
      get: {
        summary: "Get accommodation listing detail (exactAddress shown only to owner/admin)",
        tags: ["Accommodation"],
        responses: { "200": { description: "Accommodation listing detail" } },
      },
      patch: {
        summary: "Edit own accommodation listing",
        tags: ["Accommodation"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Updated accommodation listing" },
          "403": { description: "Forbidden (not owner)" },
        },
      },
    },
    "/accommodation/{id}/enquiries": {
      post: {
        summary: "Send an enquiry for an active accommodation listing",
        tags: ["Accommodation"],
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Enquiry recorded" } },
      },
    },
    "/admin/reports": {
      get: {
        summary: "List abuse reports for moderation review (admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated reports" },
          "403": { description: "Admin access required" },
        },
      },
    },
    "/admin/reports/{id}": {
      patch: {
        summary: "Review report, enforce moderation action, and write audit log (admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Report reviewed" },
          "403": { description: "Admin access required" },
        },
      },
    },
    "/admin/audit-logs": {
      get: {
        summary: "List immutable administrative audit logs (admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated audit logs" },
          "403": { description: "Admin access required" },
        },
      },
    },
    "/admin/verifications": {
      get: {
        summary: "List student verification submissions for review (admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Paginated verification submissions" },
          "403": { description: "Admin access required" },
        },
      },
    },
    "/admin/verifications/{userId}": {
      patch: {
        summary: "Approve or reject student verification and record audit log (admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Verification decision applied" },
          "403": { description: "Admin access required" },
        },
      },
    },
    "/uploads/presign": {
      post: {
        summary: "Issue a validated short-lived presigned object-storage upload URL",
        tags: ["Uploads"],
        security: [{ bearerAuth: [] }],
        responses: {
          "201": { description: "Presigned upload metadata and random storage key" },
          "400": { description: "Policy validation failure" },
          "401": { description: "Unauthorized" },
        },
      },
    },
  },
} as const;
