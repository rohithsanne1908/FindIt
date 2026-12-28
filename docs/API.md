# FindIt API

The API is mounted under `/api`. Examples below show JSON bodies and response
envelopes. Authenticated endpoints require `Authorization: Bearer <JWT>`.

## Item management

Items have a `type` of `lost` or `found`, one of these fixed categories:

- `Electronics`
- `Documents`
- `Wallets`
- `Keys`
- `Bags`
- `Clothing`
- `Accessories`
- `Other`

New reports always have status `open`. Owners may change status to `resolved`
with `PATCH`. Clients cannot set `reportedBy` or set the initial status.

### `POST /api/items`

Create a report. Requires authentication. All fields below are required; unknown
fields are rejected.

```json
{
  "title": "Blue backpack",
  "description": "A blue backpack with a notebook inside",
  "type": "lost",
  "category": "Bags",
  "location": "Central Library",
  "incidentDate": "2026-06-01"
}
```

`title` is limited to 120 characters, `description` to 2,000, and `location` to
200. `incidentDate` must be a real `YYYY-MM-DD` calendar date and cannot be in
the future.

Returns **201 Created**:

```json
{
  "success": true,
  "item": {
    "_id": "665f1a2b3c4d5e6f708192a3",
    "title": "Blue backpack",
    "description": "A blue backpack with a notebook inside",
    "type": "lost",
    "category": "Bags",
    "location": "Central Library",
    "incidentDate": "2026-06-01T00:00:00.000Z",
    "status": "open",
    "createdAt": "2026-06-01T12:00:00.000Z",
    "updatedAt": "2026-06-01T12:00:00.000Z"
  }
}
```

### `GET /api/items`

Browse reports. Public; authentication is not required. Optional query
parameters:

| Parameter | Meaning |
|---|---|
| `page` | 1-based page number; default `1`, maximum `100` |
| `limit` | Results per page; default `10`, maximum `50` |
| `type` | `lost` or `found` |
| `category` | One of the fixed categories above |
| `status` | `open` or `resolved` |
| `location` | Normalized exact location match |

Unknown query parameters and invalid values return **400 Bad Request**. Results
are sorted by `createdAt` descending, then `_id` descending. The pagination
response shape is:

```json
{
  "success": true,
  "items": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "pages": 0
  }
}
```

Location matching normalizes both the saved location and query using Unicode
NFKC normalization, whitespace trimming and collapsing, and lowercase
conversion, then compares for equality. It is not a substring search:

- A saved location `Central Library` matches query `central library`.
- A saved location `Central Library` does **not** match query `central`.
- Compatibility-equivalent Unicode and ordinary spaces match; for example,
  saved `Ｃｅｎｔｒａｌ Library` matches query `central library`.

This is exact matching after normalization, not fuzzy or partial matching.

Public browse is limited to **120 requests per minute per IP** as seen by
Express. The current in-memory limiter is per server process; when running
multiple instances, each instance maintains its own counter. Ensure Express is
configured to trust only the deployment's actual proxy hops if it is behind a
reverse proxy, so client IPs are identified correctly.

### `GET /api/items/my`

List only the authenticated user's reports. Requires authentication. Supports
the same filters, page and limit as `GET /api/items`.

### `GET /api/items/:id`

Fetch one report by MongoDB ObjectId. Public; authentication is not required.
Malformed IDs return **400** and valid IDs with no matching report return
**404**.

### `GET /api/items/:id/matches`

Find potentially corresponding lost or found reports for an owned report.
Requires authentication and ownership of the source report. Malformed IDs return
**400 Bad Request**, missing reports return **404 Not Found**, and reports owned
by another user return **403 Forbidden**. A closed source report returns
`{ "success": true, "matches": [] }` without changing its status.

The endpoint examines only open reports of the opposite type, in the exact same
category, reported by a different user. The source report is excluded. Lost
sources consider found reports whose incident date is not earlier; found sources
consider lost reports whose incident date is not later.

```json
{
  "success": true,
  "matches": [
    {
      "item": {
        "_id": "665f1a2b3c4d5e6f708192a3",
        "title": "Blue backpack",
        "description": "A blue backpack with a notebook inside",
        "type": "found",
        "category": "Bags",
        "location": "Central Library",
        "incidentDate": "2026-06-01T00:00:00.000Z",
        "status": "open",
        "createdAt": "2026-06-01T12:00:00.000Z",
        "updatedAt": "2026-06-01T12:00:00.000Z"
      },
      "score": 100,
      "matchLevel": "strong",
      "scoreBreakdown": {
        "title": { "score": 100, "weight": 30, "weightedScore": 30 },
        "category": { "score": 100, "weight": 25, "weightedScore": 25 },
        "description": { "score": 100, "weight": 20, "weightedScore": 20 },
        "location": { "score": 100, "weight": 15, "weightedScore": 15 },
        "incidentDate": { "score": 100, "weight": 10, "weightedScore": 10 }
      }
    }
  ]
}
```

Scores use normalized unique-token Dice similarity for title and description,
exact category matching, normalized exact location matching, and incident-date
proximity:

| Component | Weight | Rule |
|---|---:|---|
| Title | 30% | Unicode NFKC, lowercase, punctuation removal, whitespace normalization, stop-word removal, then unique-token Dice similarity |
| Category | 25% | 100 for exact category; category equality is required for candidate eligibility |
| Description | 20% | Same normalized unique-token Dice similarity as title |
| Location | 15% | 100 for normalized exact equality, otherwise 0 |
| Incident date | 10% | 100 on the same day, decreasing linearly to 0 at 30 or more days |

Stop-word removal applies only to text similarity tokenization. Location
normalization uses Unicode NFKC, trimming, whitespace collapse and lowercase
conversion. Final scores are rounded integers clamped to 0–100:

- **Strong match:** 80–100
- **Possible match:** 60–79
- Scores below 60 are excluded

Candidate retrieval is at most 500 reports, ordered by nearest incident date
with `_id` as a deterministic tie-breaker. The response contains at most 10
matches, sorted by descending final score and then incident-date distance and
`_id` deterministically. Matching is rate limited independently at **30 requests
per minute per IP**.

Matching items expose only public item fields. Reporter information and
`locationKey` are never returned. Scores represent text and date similarity, not
probability or proof of ownership; they do not resolve or change report status.

### `PATCH /api/items/:id`

Update an owned report. Requires authentication and ownership. Send a non-empty
JSON object containing one or more of `title`, `description`, `type`,
`category`, `location`, `incidentDate`, or `status`. Field validation is the
same as for creation; `status` may be `open` or `resolved`. Unknown fields,
including `reportedBy`, are rejected.

```json
{
  "location": "Main Library",
  "status": "resolved"
}
```

Returns **200 OK** with `{ "success": true, "item": { ... } }` using the public
item fields shown above.

### `DELETE /api/items/:id`

Delete an owned report. Requires authentication and ownership. Returns **200
OK**:

```json
{
  "success": true,
  "message": "Item deleted"
}
```

### Authentication, ownership, and errors

Creation, personal reports, updates, and deletion require a valid bearer token.
Update and delete are restricted to the report owner; attempts to modify or
delete another user's report return **403 Forbidden**. The server assigns
ownership from the authenticated user and ignores no client-supplied ownership
field: such fields are rejected by validation.

Common errors:

| Status | Meaning |
|---|---|
| `400` | Invalid request fields, query parameters, date, or ObjectId |
| `401` | Missing or invalid authentication on a protected endpoint |
| `403` | The authenticated user does not own the report |
| `404` | A valid item ID has no corresponding report |
| `429` | Public browse or matching rate limit exceeded |
| `500` | Unexpected or database error; response uses a generic message |

### Public response privacy

Item responses are built from an explicit field allowlist. They do not include
the reporter reference, reporter name or email, password hash, or internal
`locationKey`. Item title, description, category, type, status, incident date,
and the submitted location are public. Do not put phone numbers, email
addresses, or other private contact details in public item fields; the API
does not automatically redact user-entered text.

## Browse indexes and location backfill

The item collection defines indexes for:

- `createdAt` and `_id` descending, for the default browse order.
- `locationKey` plus the descending browse sort, for normalized exact location
  searches.
- `reportedBy` plus the descending browse sort, for personal reports.
- `type`, `category`, and `status` plus the descending browse sort, for
  combined equality filters.
- `status`, `type`, `category`, `incidentDate`, and `_id`, for
  matching candidate eligibility and incident-date ordering.

The internal `locationKey` is generated from the submitted location using the
same normalization used by query filtering. Existing reports need this field
backfilled before deploying code that relies on normalized location queries.
The idempotent `backfill:item-locations` utility updates existing records,
creates the browse indexes, and removes the superseded raw-location index.

The utility is deliberately restricted to MongoDB hosts `localhost` and
`127.0.0.1`; it rejects non-local hosts. IPv6 loopback URI forms are not
currently accepted. To run it against a **local** database, set the URI in the
current PowerShell session (do not put a credential-bearing URI in source
control) and run:

```powershell
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/findit"
npm --prefix server run backfill:item-locations
```

Back up the local database first and verify the target URI before running the
backfill. It has not been run against Atlas and will reject non-local hosts;
this utility is not a production/Atlas migration path. Arrange a separately
reviewed migration for any non-local deployment. Backfill existing reports
before switching traffic to the normalized location filter, or older reports
without `locationKey` will not match location queries.

Browse currently runs an exact `countDocuments` query per listing request to
preserve the `total` and `pages` response fields. This is an accepted cost at
the project's current scale and may become expensive as the collection grows.
If that happens, consider cached or approximate totals as a separate API
contract decision.

## Automated test verification

The full server test suite was verified using the installed Windows MongoDB
Community Server 8.0.40 binary:

```powershell
$env:MONGOMS_SYSTEM_BINARY = "C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe"
$env:MONGOMS_VERSION = "8.0.40"
npm --prefix server test
```

**Verified result: 32 tests passed, 0 failed.** Tests use an isolated
`MongoMemoryServer` database; they do not connect to live Atlas.
