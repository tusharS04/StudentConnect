# Product Specification

## 1. Vision

StudentConnect helps students build useful campus and city-level
relationships, exchange pre-owned essentials, find accommodation, and
share practical knowledge.

## 2. Target users

-   New students who need peers, local guidance, or accommodation.
-   Current students who want to buy/sell useful items.
-   Students moving between cities or campuses.
-   Seniors who want to share resources and mentor juniors.
-   Student communities, clubs, and verified campus representatives.

## 3. Product principles

-   Utility over engagement: no follower counts or popularity
    leaderboard.
-   Context matters: campus, course, year, interests, city and
    availability improve relevance.
-   Safety by design: report, block, moderation, privacy controls and
    verified contact options.
-   User control: clear visibility and notification preferences.
-   Trustworthy transactions: explicit order states, payment
    verification and dispute path.
## 4. Functional requirements

### 4.1 Identity and student profile

-   Email/password authentication initially; add OAuth later.
-   Email verification and password reset.
-   Profile fields: display name, institution, course, year, city,
    interests, bio and optional profile image.
-   Visibility controls for profile fields.
-   Optional student verification status. Do not expose uploaded
    verification documents publicly.

### 4.2 Discovery and connections

-   Search students by institution, course, year, city and interests.
-   Send, accept, reject and cancel connection requests.
-   Show mutual connections only where privacy settings allow.
-   Prevent duplicate or contradictory pending requests.
-   Blocked users cannot initiate new interactions.

### 4.3 Messaging

-   One-to-one conversations in the first release.
-   Persist messages in MongoDB; Socket.IO provides live delivery, not
    durable storage.
-   Conversation list, unread count, read receipt and pagination.
-   Authorization checks on every conversation and message operation.
-   Add group chat, attachments and typing indicators later.

### 4.4 Marketplace

-   Create, edit, archive and report listings.
-   Listing fields: title, description, category, condition, price,
    location, images, seller and status.
-   Search/filter by category, price range, condition and location.
-   Buyer can contact seller or place an order, depending on the chosen
    transaction model.
-   Order lifecycle: created -\> payment_pending -\> paid -\>
    fulfilment_pending -\> completed; also cancelled, failed and
    refunded paths.
-   Never trust client-submitted payment status. Verify provider
    webhooks server-side.
-   For an MVP, consider buyer-seller coordination and cash/pickup
    before implementing escrow or shipping.

### 4.5 Accommodation and roommate discovery

-   Create accommodation listing with rent, deposit, location,
    availability, occupancy, amenities and photos.
-   Roommate profile/preferences: budget range, move-in window,
    preferred area, lifestyle preferences.
-   Search by location, budget and availability.
-   Enquiry/contact flow with privacy controls.
-   Clearly label whether a listing is owner-posted, broker-posted or
    seeking a roommate.
-   Add verification and scam-reporting workflows.

### 4.6 Knowledge hub

-   Post types: experience, guide, question, resource, opportunity.
-   Topic tags: academics, internships, campus life, housing, career,
    events, etc.
-   Search and filter by topic, institution and recency.
-   Helpful/bookmark action; avoid follower counts and
    engagement-ranking mechanics.
-   Comments and accepted answers can be added after basic posting
    works.
-   Resource uploads must pass type/size validation and malware scanning
    where available.

### 4.7 Notifications

-   In-app notification records for connection requests, messages,
    listing enquiries, order changes and replies.
-   Email for important account and transaction events.
-   User preferences, deduplication and retry handling.
-   Push notifications are a later enhancement.

### 4.8 Trust and administration

-   Report user, post, listing or message.
-   Block user.
-   Admin review queue and audit trail.
-   Rate limits and anti-spam controls.
-   Moderation status: pending, visible, hidden, removed.
-   Provide an appeal/contact path for enforcement actions.

## 5. Non-functional requirements

-   Secure by default: least privilege, input validation, safe file
    handling and secrets management.
-   Reliable writes: idempotency for payment/webhook and other retryable
    operations.
-   Performance: indexed queries, bounded page sizes and cursor
    pagination for large feeds.
-   Observability: structured logs, request IDs, error tracking and
    basic metrics.
-   Maintainability: domain modules, explicit service boundaries and
    automated tests.
-   Accessibility and responsive design.
-   Privacy: collect only data needed for a feature; define retention
    and deletion behavior.

## 6. MVP scope

**Include:** auth, student profile, knowledge posts, discovery filters,
connection requests, report/block, basic notifications.

**Defer:** payments, escrow, shipping, advanced chat, group chat, video
calls, microservices, Kubernetes.

Reason: establish identity, trust, domain boundaries, query patterns and
test discipline before adding expensive workflows.

## 7. Success measures

Measure task outcomes rather than vanity metrics: - Percentage of new
users completing a useful profile. - Successful connection-request
acceptance rate. - Time to find a relevant post/listing. - Listing
enquiry-to-completion rate. - Accommodation enquiry response rate. -
Helpful-resource saves or accepted answers. - Report resolution time and
repeat abuse rate.
