# StudentConnect UI/UX Wireframe

Open the [interactive wireframe](./UI_UX_WIREFRAME.html) in a browser. It includes the first-visit sign-in/register screen, a signed-in home dashboard, responsive mobile navigation, and clickable previews of the main feature areas. The forms and cards use sample content; this is a design prototype, not a connected frontend.

## Product model used

StudentConnect is a student utility and community platform. The interface prioritizes campus relevance, trust, privacy, and useful outcomes. The project includes:

- Account registration/login, email verification and password recovery.
- Student profiles, privacy preferences, verification, data export and account deletion.
- Peer discovery, connection requests and blocks.
- Knowledge posts, search/filtering, helpful/bookmark actions, comments and accepted answers.
- One-to-one messaging and notifications.
- Student marketplace listings, enquiries, orders and order history.
- Accommodation and roommate listings, enquiries and availability.
- Admin moderation, verification review, audit history and operations tools.

## Screen 1: entry and authentication

The first visit opens on a sign-in card. A persistent sign-in/register tab switch keeps both actions in one clear entry point. Registration asks only for name, university email, password and optional institution; city and other profile details can be collected after sign-in. Email verification and password reset remain secondary flows linked from the form. The left-side message explains the student value and previews the four primary utility areas.

After successful sign-in or registration, take the student to Home. Keep the authenticated session-restoration path so returning students with a valid session go straight to Home. If verification is required, show a clear verification reminder within the signed-in experience.

## Screen 2: signed-in Home

The desktop dashboard has a top bar for global search, notifications, messages and account access; a left navigation rail; a central home feed; and a right rail for profile completion, student suggestions and recent updates. Home provides small, contextual previews of the Knowledge Hub, Marketplace and Accommodation. Dedicated module pages handle full search, filters, create/edit forms, detail views and lifecycle actions.

The mobile layout removes the left and right rails, keeps search and key actions in the top bar, and provides a fixed bottom bar for Home, Discover, Knowledge, Messages and Profile. Marketplace, Accommodation, Notifications and remaining destinations stay available from Home shortcuts or a compact menu in the implemented product.

## Navigation and feature mapping

| Destination | Key content and actions |
| --- | --- |
| Home | Welcome, global search, module shortcuts, knowledge preview, marketplace/housing previews, profile completion, people suggestions and recent notifications |
| Discover students | Search by name/interests; institution, course, year and city filters; connect; incoming/outgoing requests; accepted peers; blocked users |
| Knowledge Hub | Search and filter guides, experiences, questions, resources and opportunities; compose/edit; helpful; bookmark; comments; accept answer; report |
| Marketplace | Search and filter items; item detail; list/edit/archive; contact seller; enquiry/order status; buyer/seller order history |
| Accommodation | Search by city, budget, dates, type and radius; room/roommate cards; listing type and verification context; enquire; create/edit/pause/rent |
| Messages | Conversation list, durable chat history, send message, read state and connection-aware access |
| Notifications | Requests, replies, enquiries, order changes and account updates; mark read and mark all read |
| My Profile | Profile fields, city visibility, privacy preferences, student verification, data export, account deletion and sign out |
| Admin Ops (admin only) | Abuse reports, moderation actions, verification queue, audit logs, failed jobs and order reconciliation |

## Trust and interaction notes

- Show verification status as a simple badge and never expose verification evidence publicly.
- Keep exact accommodation addresses private in browse cards; show an approximate area until an authorized enquiry flow.
- Make report/block actions available in relevant user-generated content and profile menus.
- Use neutral, generic authentication errors and avoid exposing whether an email is registered.
- Show clear loading, empty, failure, success and confirmation states for searches, forms, deletion, orders and moderation.
- Do not add follower counts or popularity leaderboards. Prefer campus/context relevance and helpfulness.
- Provide labels and keyboard focus for controls; preserve readable contrast and usable touch targets on mobile.

## Difference from the current implementation

The current React app already has routed views for Knowledge, Marketplace, Accommodation, Account/Profile, Messages, Notifications, Network and Admin. Its `/` route currently combines the auth/profile panel with several feature panels, and its visual styling is a compact single-column utility UI. The wireframe proposes making authentication the unauthenticated entry experience and making `/` a focused Home dashboard after authentication. It is a design direction and does not change the current app behavior.
