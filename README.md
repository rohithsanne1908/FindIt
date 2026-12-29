# FindIt — Smart Lost and Found Management System

FindIt is a MERN web application for reporting lost and found belongings, discovering potentially related reports, and privately verifying ownership before an item is marked returned.

> **Matching scores are similarity signals, not proof of ownership.** Claim decisions belong to the finder, and a report is resolved only after both claimant and finder confirm the handover.

## The problem

Lost belongings are often reported across disconnected channels, while found items may be difficult for their owners to discover. A title or location match alone is not enough to establish ownership and can reveal too much information if identifying details are posted publicly.

FindIt brings reports into one searchable place, surfaces plausible lost/found connections, and provides a separate, private claim process for evidence and handover decisions.

## Objectives and features

- Create accounts and sign in with token-based authentication.
- Create, browse, filter, edit, resolve, and delete lost and found reports.
- Search reports by type, category, status, and normalized exact location.
- View possible matches with a transparent weighted score and component breakdown.
- Submit private ownership evidence for an eligible found report, optionally linked to the claimant’s compatible lost report.
- Let finders review claims and approve or reject them; let claimants withdraw pending claims.
- Support approved-claim cancellation under the consent rules and require both parties to confirm a successful handover.
- Keep reporter identity and claim evidence out of public item responses.

## Verified behavior

The recorded project verification results are:

- **Backend:** 55 automated tests passed, 0 failed.
- **Frontend:** ESLint and the production build passed.
- **Browser checks:** registration, login, dashboard, lost/found reporting, browsing, and smart matching were verified.
- The matching demonstration returned **84/100 (Strong Match)**.
- Claim submission, finder approval, and dual handover confirmation were verified; successful handover resolved the reports.

These are project verification results, not a claim that FindIt is deployed. Browser checks were manual; no automated frontend browser/E2E test suite is configured.

## AI-Assisted Development Using Code0

Code0 was used as a coding assistant during FindIt development. The activities below reflect the implementation and verification recorded for this project; matching assistance did not replace API validation, automated tests, or browser checks.

### 1. Frontend components and API integration

- **Development task:** Build the React application around the existing authentication, item, matching, and claim APIs.
- **How Code0 assisted:** Implemented reusable UI components, route protection, authentication state, the centralized Axios client, and the dashboard, report, browse, detail, matching, and claim pages using the documented request and response contracts.
- **Independent verification:** Registration, login, dashboard access, lost/found reporting, browsing, and smart matching were checked in the browser. Frontend ESLint and the production build passed.
- **Outcome:** The responsive frontend uses the existing backend APIs and displays server-backed application data.

### 2. Backend APIs and request validation

- **Development task:** Implement and maintain authenticated account, item, and claim endpoints with validation and consistent error handling.
- **How Code0 assisted:** Worked with the Express, Mongoose, Zod, and JWT architecture to build route/controller/service behavior, validate request bodies and query parameters, enforce ownership checks, and document API contracts.
- **Independent verification:** The recorded full backend test run passed **55 tests with 0 failures**, including authentication, item validation, authorization, pagination, and claim behavior.
- **Outcome:** The backend rejects invalid and unknown request fields and applies server-side authentication and authorization rather than relying on frontend checks.

### 3. Smart item matching

- **Development task:** Surface plausible lost/found report pairs with explainable score components.
- **How Code0 assisted:** Implemented the candidate filters and deterministic weighted scoring based on title, category, description, normalized exact location, and incident-date proximity; added component score details and clarified that a match is not proof of ownership.
- **Independent verification:** Automated matching tests passed, and a browser demonstration returned **84/100**, classified as **Strong Match**.
- **Outcome:** Users can review ranked possible matches and their score breakdown without the system treating similarity as ownership evidence.

### 4. Ownership claims and dual handover

- **Development task:** Add a private claim lifecycle that protects evidence and prevents inconsistent item or claim state under concurrent requests.
- **How Code0 assisted:** Implemented claim persistence, validation, authorized claim views and actions, unique indexes, transaction-backed approval and handover, cancellation rules, and cleanup of competing claims when an item is returned.
- **Independent verification:** The recorded integration suite passed as part of the 55-test backend run. Browser checks verified claim submission, finder approval, both handover confirmations, and successful report resolution.
- **Outcome:** Evidence is shared only with the claimant and finder; the reports resolve after both parties confirm the handover.

### 5. Debugging and frontend verification

- **Development task:** Investigate the “Invalid request” response on the My reports page at `localhost:5173/reports`.
- **How Code0 assisted:** Compared the frontend query with the backend’s strict Zod item-query schema and found that the page sent empty `type` and `status` strings. Updated the client to omit unselected filters while keeping supported pagination parameters.
- **Independent verification:** The original failure was observed in the running frontend. After the fix, frontend ESLint and the production build passed; a post-fix browser retest is not recorded.
- **Outcome:** The My reports request no longer sends empty enum filters, and the backend validation rules remain unchanged.

## Technology stack

| Area | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript, React Router, Axios, CSS, Lucide React |
| Backend | Node.js, Express, JavaScript, Zod, JWT, bcryptjs |
| Database | MongoDB, Mongoose |
| Testing | Node.js test runner, Supertest, MongoDB Memory Server / MongoMemoryReplSet |

## Architecture

The React client calls the Express JSON API under `/api`. Express routes apply authentication, validation, and rate limits before controllers and services perform database operations through Mongoose. Public item responses are explicitly allowlisted; claim evidence is serialized only for the claimant and the owner of the associated found item.

Claim transitions and related item writes use MongoDB transactions. The backend must therefore connect to a MongoDB replica set, including for claim workflows. On startup, the server connects to MongoDB and waits for required claim indexes before listening.

### Repository layout

```text
FindIt/
├── client/
│   ├── public/
│   └── src/
│       ├── components/   # Shared navigation and UI components
│       ├── context/      # Authentication state
│       ├── pages/        # Landing, auth, reports, matches, and claims
│       ├── services/     # Central Axios API client
│       └── utils/        # Categories and display/date helpers
├── server/
│   ├── src/
│   │   ├── config/       # MongoDB connection
│   │   ├── controllers/  # HTTP request handlers
│   │   ├── middleware/   # Authentication
│   │   ├── models/       # User, Item, and Claim schemas
│   │   ├── routes/       # Auth, item, and claim endpoints
│   │   ├── scripts/      # Local item-location backfill
│   │   ├── services/     # Matching and claim lifecycle logic
│   │   └── validators/   # Zod request schemas
│   └── test/             # Backend integration and unit tests
├── docs/
│   └── API.md            # Request, response, lifecycle, and migration details
└── screenshots/
```

## Data models

| Model | Main fields and purpose |
|---|---|
| **User** | Name, unique email, password hash, and role. The hash is excluded from normal queries and removed from JSON output. |
| **Item** | Title, description, `lost`/`found` type, fixed category, public location, incident date, `open`/`resolved` status, reporter reference, and timestamps. The normalized `locationKey`, reporter reference, and coordination revision are internal. |
| **Claim** | Found-item reference, claimant, optional linked lost report, private evidence, lifecycle status, decision and handover metadata, cancellation metadata, and an internal active marker. The active marker is true only for pending and approved claims. |

The fixed item categories are `Electronics`, `Documents`, `Wallets`, `Keys`, `Bags`, `Clothing`, `Accessories`, and `Other`.

## API overview

The API is mounted at `http://localhost:5000/api` by default. Protected endpoints require `Authorization: Bearer <JWT>`. Request and response examples, limits, validation rules, and error behavior are documented in [`docs/API.md`](docs/API.md).

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/health` | Public | Health response |
| `POST /api/auth/register` | Public | Create a user account |
| `POST /api/auth/login` | Public | Authenticate and return a JWT |
| `GET /api/auth/me` | Authenticated | Restore the current session |
| `GET /api/items` | Public | Browse and filter reports with bounded pagination |
| `GET /api/items/:id` | Public | Read one privacy-safe report |
| `POST /api/items` | Authenticated | Create a lost or found report |
| `GET /api/items/my` | Authenticated | List the current user’s reports |
| `PATCH /api/items/:id` | Owner | Edit or resolve a report, subject to claim safeguards |
| `DELETE /api/items/:id` | Owner | Delete a report when claim history permits |
| `GET /api/items/:id/matches` | Authenticated owner | Find possible opposite-type matches |
| `POST /api/items/:id/claims` | Authenticated | Submit a private claim for an open found report |
| `GET /api/items/:id/claims` | Found-report owner | List claims received for that report |
| `GET /api/claims/mine` | Authenticated claimant | List submitted claims |
| `POST /api/claims/:claimId/approve` | Finder | Approve a pending claim |
| `POST /api/claims/:claimId/reject` | Finder | Reject a pending claim |
| `POST /api/claims/:claimId/withdraw` | Claimant | Withdraw a pending claim |
| `POST /api/claims/:claimId/cancellation` | Claimant or finder | Cancel an approved claim under the cancellation rules |
| `POST /api/claims/:claimId/handover-confirmation` | Claimant or finder | Submit explicit handover confirmation |

## Smart matching

The matching service first considers only open reports that have the opposite type, the same category, a different reporter, and a compatible incident-date order. It retrieves at most 500 candidates and returns at most 10 eligible matches with scores of 60 or higher.

The final score is the rounded, clamped weighted sum:

```text
score =
  0.30 × title similarity
  + 0.25 × category score
  + 0.20 × description similarity
  + 0.15 × location score
  + 0.10 × incident-date proximity
```

- **Title and description:** NFKC-normalized, lowercased, punctuation-normalized unique-token Dice similarity; configured stop words are removed.
- **Category:** exact equality scores 100. Category equality is also required for candidate eligibility.
- **Location:** NFKC-normalized, trimmed, whitespace-collapsed, case-insensitive exact equality scores 100; otherwise 0. This is not a partial-location search.
- **Incident date:** 100 on the same day, decreasing linearly to 0 at 30 or more days apart.
- **Labels:** `Strong Match` is 80–100; `Possible Match` is 60–79; scores below 60 are not returned.

Results include each component’s score, weight, and weighted contribution. Scores do not prove ownership, approve claims, or modify report status.

## Private ownership claims and handover

An authenticated user may claim another user’s open found report and provide private ownership evidence. A claimant may optionally link their own open lost report when it is category-compatible and its incident date is not later than the found report. The API validates all evidence and rejects duplicate active claims.

The normal lifecycle is:

```text
pending ──> approved ──> completed
    ├── rejected
    └── withdrawn
approved ──> cancelled
```

Only the finder may approve or reject a pending claim; only the claimant may withdraw one. An approved claim reserves its found item and, when linked, its lost report. A successfully returned item is completed only after both the claimant and finder explicitly confirm. In the completion transaction, FindIt resolves the found report and any still-valid linked lost report, and rejects competing pending claims that reference either the returned found item or the newly resolved lost report.

An approved claim can be cancelled if handover fails. Before either handover confirmation, one party may cancel it. After confirmation has started, both parties must consent. Cancellation retains claim history and releases the approval reservation; the reports remain open.

These coordinated operations use transactions and unique partial indexes to protect against concurrent requests. Existing deployments may require a **manual index migration** before rollout; do not drop or replace live indexes without reviewing the migration instructions in [`docs/API.md`](docs/API.md).

## Security and privacy

- Passwords are hashed; password hashes are not returned in user JSON.
- JWT authentication protects session restoration, report management, matching, and claim operations. The server enforces ownership and party authorization.
- Zod request schemas reject invalid values and unknown fields, including client-supplied ownership fields.
- Public item responses use an allowlist and omit reporter identity, email, internal location keys, and coordination revisions.
- Claim evidence is returned only to the claimant and the owner of the found item. Public item endpoints do not expose claim evidence or internal claim markers.
- Claim transitions and guarded item updates/deletions use transactions, coordination revisions, and database uniqueness constraints to keep concurrent state changes consistent.
- Helmet headers, input validation, bounded pagination, and process-local rate limits are enabled.

Report titles, descriptions, and locations are public. Do not include phone numbers, email addresses, passwords, government identification numbers, or private ownership evidence in those fields. The API does not automatically redact user-entered text.

## Installation and configuration (Windows PowerShell)

### Prerequisites

- Node.js and npm.
- A MongoDB replica-set connection for transactional claim operations. Configure a local replica set or use an authorized replica-set MongoDB connection.

From the repository root, install the two applications:

```powershell
npm --prefix server install
npm --prefix client install
```

Create the server environment file from the safe template if it does not exist:

```powershell
if (-not (Test-Path server\.env)) { Copy-Item server\.env.example server\.env }
```

Edit `server\.env` locally and set `MONGODB_URI` to your replica-set URI and `JWT_SECRET` to a long random secret. The template also defines `PORT` (default `5000`) and `JWT_EXPIRES_IN` (default `1h`). Never commit real credentials.

The client defaults to `http://localhost:5000/api`. To override it, create `client\.env` from `client\.env.example` and set `VITE_API_URL` to the API base URL. Vite reads client environment variables at startup.

Open two PowerShell terminals at the repository root:

```powershell
# Terminal 1 — Express API
npm --prefix server run dev
```

```powershell
# Terminal 2 — React/Vite frontend
npm --prefix client run dev
```

Vite prints the local frontend URL (normally `http://localhost:5173`). The API listens on port `5000` unless `PORT` is configured otherwise.

## Automated tests and checks

The backend tests use isolated in-memory MongoDB databases; transaction integration tests use replica sets and do not connect to Atlas. To run the verified Windows test command with the installed MongoDB 8.0.40 binary:

```powershell
$env:MONGOMS_SYSTEM_BINARY = "C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe"
$env:MONGOMS_VERSION = "8.0.40"
npm --prefix server test
```

To run the frontend quality checks:

```powershell
npm --prefix client run lint
npm --prefix client run build
```

## Screenshots

### Landing page
![FindIt landing page](screenshots/01-landing-page.png)

### User dashboard
![FindIt user dashboard](screenshots/02-user-dashboard.png)

### Browse items
![FindIt browse items page](screenshots/03-browse-items.png)

### Smart matching
![FindIt smart matching results](screenshots/04-smart-matching.png)

### Ownership claim
![FindIt ownership claim workflow](screenshots/05-ownership-claim.png)

### Handover completed
![FindIt completed handover](screenshots/06-handover-completed.png)

## Current limitations and future enhancements

Current implementation limitations:

- Smart matching is deterministic text/date similarity, not an ownership verdict or a machine-learning prediction.
- Location filtering is normalized exact equality, not partial or geographic search.
- Rate-limit counters are stored per server process; a multi-instance deployment would need coordinated limiting and correctly configured proxy trust.
- The frontend has lint and production-build checks, but no automated browser/E2E suite.
- Claim transactions require a replica set. Existing deployments may need the manual claim-index migration described in the API documentation.
- The item-location backfill utility is restricted to local MongoDB hosts and is not an Atlas migration tool.
- User-entered public report fields are not automatically scrubbed for contact information.
- FindIt is not documented here as deployed to a production environment.

Possible future enhancements, not currently implemented, include automated frontend E2E coverage, coordinated rate limiting for multi-instance deployments, richer location search, and optional report images or user notifications.
