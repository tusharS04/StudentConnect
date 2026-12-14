# Security, Privacy and Trust

## Authentication

-   Hash passwords with Argon2id or bcrypt using current secure
    parameters.
-   Never store plaintext passwords, reset tokens or verification
    tokens.
-   Use short-lived access credentials and secure refresh/session
    rotation.
-   Protect browser cookie flows against CSRF; use HttpOnly, Secure and
    appropriate SameSite settings.
-   Rate-limit login, registration, password reset and verification
    attempts.
-   Return generic login/reset responses where needed to prevent account
    enumeration.

## Authorization

-   Default deny. Every endpoint must verify the actor can access the
    target resource.
-   A user may edit only their own profile, listing and post.
-   A conversation participant check is required for every message
    read/write.
-   Admin actions require explicit role checks and audit records.
-   Do not rely on hidden UI controls as authorization.

## Input and output

-   Validate all input with schemas; reject unexpected fields where
    practical.
-   Normalize email and other identifiers.
-   Escape or sanitize user-generated rich text before rendering.
-   Set request body and upload size limits.
-   Use parameterized database operations; never build raw query objects
    from untrusted input.
-   Configure CORS narrowly and set security headers.

## File uploads

-   Upload directly to object storage using short-lived signed URLs
    where appropriate.
-   Validate MIME type, extension, file size and actual file signature.
-   Generate random storage keys; do not trust user filenames.
-   Keep private documents in private buckets.
-   Scan files where feasible; never execute uploaded content.
-   Serve images through controlled URLs/CDN transformations.

## Payments

-   Verify webhook signatures.
-   Persist provider event IDs and process idempotently.
-   Reconcile payment state with the provider for ambiguous outcomes.
-   Never store card numbers or CVV.
-   Treat browser redirects as UX only, not payment proof.
-   Define refund, cancellation, seller fulfilment and dispute policies
    before enabling real transactions.

## Messaging and abuse prevention

-   Block and report controls.
-   Rate-limit message creation and connection requests.
-   Prevent users from messaging blocked users.
-   Add spam heuristics and moderation review for suspicious behavior.
-   Define retention and deletion policies for messages and attachments.
-   Do not expose read receipts or online status if user settings
    disable them.

## Privacy

-   Collect the minimum data required.
-   Make profile visibility explicit.
-   Do not reveal exact accommodation addresses publicly by default.
-   Restrict access to student verification evidence.
-   Define account export/deletion and retention behavior.

## Operational security

-   Keep secrets in environment/secret manager, never in Git.
-   Separate development, staging and production credentials.
-   Patch dependencies and run dependency/security scanning.
-   Back up MongoDB and test restore procedures.
-   Use structured audit logs for sensitive administrative actions.
-   Redact tokens, passwords, payment details and private message bodies
    from logs.
