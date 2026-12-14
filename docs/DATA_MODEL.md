# Data Model and MongoDB Design

## 1. Modeling principles

-   Model around access patterns and aggregate boundaries, not only
    nouns.
-   Embed small data read and updated with the parent; reference
    independently growing entities.
-   Put ownership and authorization-relevant IDs on documents.
-   Use explicit enums and schema validation.
-   Add indexes based on actual query patterns; inspect explain plans.
-   Use MongoDB transactions only when a multi-document invariant truly
    requires them and the deployment supports transactions.

## 2. Core collections

### users

``` js
{
  _id,
  email,                 // unique, normalized
  passwordHash,
  emailVerifiedAt,
  role: "student" | "admin",
  status: "active" | "suspended" | "deleted",
  createdAt, updatedAt
}
```

Indexes: unique `{ email: 1 }`; `{ status: 1, createdAt: -1 }` only if
needed.

### studentProfiles

``` js
{
  _id,
  userId,                // unique reference to users
  displayName,
  institutionId,
  course,
  studyYear,
  city,
  interests: [String],
  bio,
  avatarKey,
  visibility: { city: "public" | "connections" | "private" },
  verificationStatus: "unverified" | "pending" | "verified" | "rejected",
  createdAt, updatedAt
}
```

Indexes: unique `{ userId: 1 }`; discovery indexes based on filters,
e.g. `{ institutionId: 1, studyYear: 1, city: 1 }`.

### connectionRequests

``` js
{
  _id,
  requesterId,
  recipientId,
  status: "pending" | "accepted" | "rejected" | "cancelled",
  createdAt, updatedAt
}
```

Enforce one canonical pair representation (e.g. lower/higher sorted IDs)
for uniqueness, while retaining requester/recipient direction. Index
unique `{ pairKey: 1 }`; `{ recipientId: 1, status: 1, createdAt: -1 }`.

### conversations

``` js
{
  _id,
  participantIds: [ObjectId], // exactly 2 for MVP
  lastMessageId,
  lastMessageAt,
  createdAt, updatedAt
}
```

Index `{ participantIds: 1, lastMessageAt: -1 }`. Validate participant
membership on every read/write.

### messages

``` js
{
  _id,
  conversationId,
  senderId,
  body,
  clientMessageId,
  createdAt,
  editedAt,
  deletedAt
}
```

Indexes: `{ conversationId: 1, createdAt: -1, _id: -1 }`; unique
`{ senderId: 1, clientMessageId: 1 }` for idempotent sends.

### listings

``` js
{
  _id,
  sellerId,
  title,
  description,
  category,
  condition,
  priceMinor,            // integer in smallest currency unit
  currency,
  location: { city, area, geo? },
  imageKeys: [],
  status: "draft" | "active" | "reserved" | "sold" | "archived" | "removed",
  moderationStatus,
  createdAt, updatedAt
}
```

Indexes: `{ status: 1, category: 1, createdAt: -1, _id: -1 }`; seller
index `{ sellerId: 1, createdAt: -1 }`. Add geospatial index only if geo
queries are required.

### orders

``` js
{
  _id,
  buyerId,
  sellerId,
  listingId,
  amountMinor,
  currency,
  status,
  paymentProvider,
  providerOrderId,
  providerPaymentId,
  idempotencyKey,
  createdAt, updatedAt
}
```

Indexes: unique `{ idempotencyKey: 1 }`;
`{ buyerId: 1, createdAt: -1 }`; `{ sellerId: 1, createdAt: -1 }`;
unique provider payment/event identifiers where applicable.

### accommodationListings

``` js
{
  _id,
  ownerId,
  listingType: "room" | "shared_room" | "looking_for_roommate",
  title,
  description,
  rentMinor,
  depositMinor,
  currency,
  city,
  area,
  geo?,
  availableFrom,
  occupancy,
  amenities: [],
  imageKeys: [],
  status: "active" | "paused" | "rented" | "removed",
  createdAt, updatedAt
}
```

Indexes: `{ status: 1, city: 1, rentMinor: 1, availableFrom: 1 }`.

### knowledgePosts

``` js
{
  _id,
  authorId,
  type: "experience" | "guide" | "question" | "resource" | "opportunity",
  title,
  body,
  topicTags: [],
  institutionId?,
  attachmentKeys: [],
  moderationStatus: "pending" | "visible" | "hidden" | "removed",
  helpfulCount,          // denormalized; update safely
  createdAt, updatedAt
}
```

Indexes: `{ moderationStatus: 1, createdAt: -1, _id: -1 }`;
`{ topicTags: 1, createdAt: -1 }`; author index. Text search may start
with MongoDB text indexes; evaluate Atlas Search or a dedicated search
engine only when relevance requirements grow.

### notifications

``` js
{
  _id,
  recipientId,
  type,
  actorId?,
  entityType?,
  entityId?,
  readAt?,
  dedupeKey,
  createdAt
}
```

Indexes: `{ recipientId: 1, readAt: 1, createdAt: -1 }`; unique
`{ dedupeKey: 1 }` where dedupe semantics are appropriate.

### reports and blocks

Reports store reporter, target type/ID, reason, evidence references,
status and reviewer audit fields. Blocks use unique
`{ blockerId: 1, blockedId: 1 }`.

## 3. Important modeling decisions

-   Store money as integer minor units, never floating-point values.
-   Store images as object-storage keys, not base64 in MongoDB.
-   Store message body separately from conversation metadata.
-   Do not embed unbounded arrays such as all messages, comments or
    notifications in a user document.
-   Avoid storing derived counts unless reads justify it; define
    consistency strategy for denormalized counters.
-   Keep private verification documents in restricted storage with short
    retention.
-   Use soft deletion only where product/legal requirements need it;
    define what deletion means for messages, orders and audit records.

## 4. Search and indexes

Start with MongoDB indexes and measured query patterns. For every list
endpoint: 1. Identify filters. 2. Identify sort order. 3. Create a
compound index matching equality filters followed by sort/range fields.
4. Run `explain("executionStats")`. 5. Check for collection scans and
large in-memory sorts. 6. Revisit indexes as query patterns change.

Do not add every imaginable index: indexes increase write cost and
storage.
