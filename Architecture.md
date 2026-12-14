# PlaySphere — Architecture

**Status:** Proposed logical architecture derived from the PRD  
**Baseline:** PlaySphere PRD v1.0, November 22, 2026

## 1. Architecture goals

The architecture must:
- Deliver a web-based full-stack application for a single gaming café.
- Keep React frontend and Express backend responsibilities separate.
- Expose REST APIs.
- Use Node.js 24 LTS, Express.js, Prisma ORM 7, PostgreSQL 18, JWT, and bcrypt.
- Enforce role-based authorization on protected operations.
- Preserve operational and financial history.
- Prevent conflicting station reservations and simultaneous sessions.
- Remain achievable at the expected pilot scale.

## 2. High-level structure

```text
[Desktop / Mobile Browser]
          |
          v
[React.js Application]
  - Role-aware navigation
  - Customer booking UI
  - Owner/employee operations UI
          |
          | HTTPS + REST/JSON
          v
[Node.js 24 + Express.js API]
  - Authentication middleware (JWT)
  - Authorization / role checks
  - Request validation
  - Route and controller layer
  - Business/service layer
  - Prisma data-access layer
          |
          v
[Prisma ORM 7 / Prisma Client]
          |
          v
[PostgreSQL 18]
  Users | Categories | Stations | Reservations
  Gaming Sessions | Payments | Operational records
```

The PRD specifies this technology stack and separation of responsibilities. The internal module boundaries above are an implementation organization, not additional product requirements.

## 3. Main components

### 3.1 React frontend
Responsibilities:
- Render responsive screens for modern desktop and mobile browsers.
- Present navigation and actions according to the authenticated role.
- Support customer registration/login, facility/pricing display, reservation creation and booking history.
- Support owner/employee operational workflows for stations, reservations, sessions, and payments.
- Display owner dashboard summaries and historical information where authorized.
- Provide clear validation and error feedback.

The frontend is not a security boundary. The API must independently enforce permissions.

### 3.2 Express REST API
Responsibilities:
- Receive and validate HTTP requests.
- Authenticate JWT-bearing requests.
- Authorize actions based on role and, where applicable, ownership or employee permissions.
- Apply business rules before changing data.
- Coordinate database operations through Prisma.
- Return consistent success and error responses.
- Avoid exposing secrets or sensitive configuration to browser code.

Suggested logical layers:
- `routes`: URL and HTTP-method mapping.
- `middleware`: authentication, authorization, validation, error handling.
- `controllers`: HTTP input/output handling.
- `services`: business workflows and transaction boundaries.
- `prisma`: schema, migrations, and generated client.

### 3.3 Authentication and authorization
- Registration and login use email/password.
- Passwords are hashed with bcrypt; never store plaintext passwords.
- JWT is used for authentication tokens.
- Protected endpoints verify the token and the user's active account status.
- Role checks are applied server-side.
- Owner, Employee, and Customer are the primary roles.
- Guests do not need an account to browse public categories, check availability,
  or reserve. Guest holds use a high-entropy access token whose hash is stored;
  guest identity and payment history are never exposed by public browsing APIs.
- Staff-entered guest workflows remain Owner/Employee-authorized and do not
  create a guest User account.

Token lifetime, refresh-token strategy, token transport, and account recovery are not specified by the PRD and require implementation/security decisions.

### 3.4 Data layer
- PostgreSQL 18 is the relational database.
- Prisma ORM 7 / Prisma Client manage database operations.
- CUID-based identifiers are used for records.
- Foreign keys, unique constraints, required-field validation, timestamps, and decimal financial fields are required.
- Deactivation must preserve relevant historical records.

## 4. Domain modules

| Module | Main responsibilities | Primary roles |
|---|---|---|
| Identity & users | Customer registration/login, account status, employee account management | All; employee management Owner |
| Customer lookup | Staff-only registered-customer email/contact search and guest identity search | Employee, Owner |
| Categories & stations | Category CRUD, base hourly rate, station registration, status, station override | Owner; employees as permitted |
| Reservations | Public category/availability browsing, account and guest holds, overlap checks, cancellation workflow, operating-hours validation | Public visitor, Customer, Employee, Owner |
| Gaming sessions | Start/end session, 30-minute block billing, completed-session history and balances | Employee, Owner |
| Payments | Record/verify payments, payment status/history, allocations, refunds, transaction review | Employee, Owner; customers see only their own records |
| Dashboard & reports | Station counts and derived RESERVED status, active/completed sessions, upcoming reservations, category revenue | Owner; operational records to authorized staff |

## 5. Core data relationships

```text
User (customer/owner/employee)
  | 1
  |----< Reservation >---- 1 Station >---- 1 StationCategory
  |
  |----< GamingSession >---- 1 Station
             |
             |---- 0..* Payment

Guest customer details may be recorded on employee-created
reservation/session workflows without a registered User account.
```

This is a conceptual relationship view. The exact guest representation and whether one session can have multiple payments are implementation details to validate.

## 6. Critical business workflows

### 6.1 Reservation creation
1. Let visitors browse active category cards, prices, stations, and availability without logging in.
2. Require café-local operating hours to be configured before accepting a booking; validate the full interval in `Asia/Dhaka`.
3. Select either an authenticated customer account or a guest identity with required name and contact details.
4. Confirm the station is active and eligible; reject maintenance/inactive stations and overlapping eligible reservations.
5. Create a ten-minute hold using the station-row lock and idempotency key. A guest hold stores no Customer/User ID and is accessible only through a token hash.
6. Require the 30% locked-price advance and staff verification before confirming the reservation.
7. Keep public responses limited to booking data; do not expose guest details, other bookings, or payment history.

**Integrity requirement:** confirmed reservations and active holds must not overlap for the same station. Availability reads are advisory; enforce the half-open interval conflict rule inside the station-locked transaction for both account and guest bookings. Cancelled and `NO_SHOW` reservations no longer block a slot.

Staff-facing station status is derived rather than persisted: an active gaming
session has priority as `IN_USE`; otherwise a confirmed reservation is shown
as `RESERVED` from 30 minutes before its scheduled start through its actual
reserved interval. The early display window does not change the reservation
interval or availability rule. Staff may mark a reservation `NO_SHOW` only
after its scheduled start and only if no session has started.

### 6.2 Start a gaming session
1. Authenticate an authorized employee (or owner).
2. Verify station exists and is AVAILABLE.
3. Reject MAINTENANCE, INACTIVE, or already IN_USE stations.
4. Verify there is no other active session for that station.
5. Create session with start timestamp and station/customer or guest reference.
6. Update station status consistently with the active session.
7. Commit related changes atomically.

### 6.3 Complete a gaming session
1. Verify session is active and has a valid start time.
2. Record end timestamp.
3. Calculate duration.
4. Resolve applicable rate (station override when applicable, otherwise category base rate).
5. Calculate billable 30-minute blocks using the saved hourly-rate snapshot; round partial blocks up and floor the final total to a lower multiple of BDT 5.
6. Store final duration/charge and completion state.
7. Reconcile station status with remaining active reservations and maintenance state.
8. Make the completed session available in history.

When an estimated end exists, compare its block count with the actual/current end block and use the larger for the projected amount. Completed historical charges remain unchanged. Completing a session remains committed even if the follow-up payment screen fails to load.

Session completion returns the saved session identity to the frontend, which
opens payment collection for that exact session. The payment view gets the
backend-computed final charge, linked reservation advance/previous allocations,
and outstanding amount; it uses an idempotency key and does not undo session
completion if payment collection fails. Completed sessions are listed
separately from active sessions with server-side name/date filters and
pagination.

### 6.4 Record a payment
1. Authenticate authorized employee or owner.
2. Validate amount, method, date, and associated service/session.
3. Create payment record with appropriate state.
4. Preserve transaction history; do not erase financial records when an account is deactivated.
5. Permit owner transaction review.

Phase 7 payment policy is approved: CASH, BKASH, NAGAD, CARD, and BANK_TRANSFER are supported; 30% reservation advances use locked pricing; payments support allocation, verification, partial/full refunds, and immutable audit history.

Online reservation requests create a separate ten-minute hold, not a Reservation lifecycle state. A customer submits the transaction reference; OWNER/EMPLOYEE verification atomically creates the confirmed reservation and allocates its advance. Expired holds release slots even if proof is pending. Late payments remain unallocated for manual handling and can be applied elsewhere only with recorded customer consent. Customer cancellation and no-show forfeit the advance; café cancellation records a separate full refund. Aggregate payment status is calculated from verified allocations and processed refunds.

## 7. Authorization baseline

| Operation | Owner | Employee | Customer |
|---|---:|---:|---:|
| Manage employees | Yes | No | No |
| Manage categories | Yes | As permitted | No |
| Manage stations | Yes | As permitted | No |
| Configure pricing | Yes | No | No |
| View reservations | All | Operational | Own |
| Create reservation | If needed | On behalf | Own |
| Manage sessions | Yes | Yes | No |
| Manage payments | Yes | Yes | No |
| View payment records | All | Operational | Own, where available |
| Manage own account | Yes | Yes | Yes |

Authorization must also check record ownership for customer endpoints. The exact employee permission configuration mechanism is not defined in the PRD.

## 8. API design conventions

The PRD requires REST APIs but does not prescribe paths or payload shapes. The following are proposed resource groupings, not source-defined endpoint contracts:

| Resource group | Intended capabilities |
|---|---|
| `/api/auth` | Customer registration and login |
| `/api/users` | Own account; owner employee management |
| `/api/customers/search` | Staff-only registered-customer and guest lookup; never public |
| `/api/categories` | List categories; Owner category management and image upload/removal |
| `/api/stations` | List availability; authorized station management |
| `/api/reservations` | Customer booking, own bookings, operational management |
| `/api/public` | Public category/station/availability reads and token-protected guest holds |
| `/api/business-hours` | Owner-only operating-hours read/update |
| `/api/sessions` | Start, complete, list/history |
| `/api/payments` | Record and review payment records |
| `/api/dashboard` | Owner operational and revenue summaries |
| `/api/reports/sales` | Owner-only daily, weekly, or monthly verified-allocation and processed-refund aggregates, including net revenue by saved category attribution |

Use HTTP status codes consistently, validate request bodies/parameters, and return actionable but non-sensitive error messages. Exact response envelopes, pagination, filtering, and versioning remain implementation choices.

The implemented sales endpoint returns only time buckets and BDT totals. It
counts verified payment allocations once at verification time and subtracts
processed refunds at processing time, using Asia/Dhaka reporting boundaries.
This is an operational collections summary, not an authoritative accounting
report.

The Owner category-revenue chart attributes verified allocations to the
category snapshot saved on the reservation/session and subtracts processed
refunds proportionally. Pending or unverified payments are excluded. Employee
navigation's payment-verification indicator is based on unresolved submitted
references, not ordinary unpaid balances.

## 9. Reliability, security, and operations

- Validate all client-supplied data on the server.
- Use parameterized/ORM-managed database access.
- Keep secrets in environment configuration, never in frontend bundles or public repositories.
- Handle database failures without crashing the application.
- Use database transactions for multi-record operations affecting station/session/reservation consistency.
- Apply unique constraints and foreign keys.
- Prevent duplicate emails and station numbers.
- Preserve historical records through deactivation rather than destructive deletion.
- Use decimal database types for money.
- Test protected endpoints and conflicting concurrent operations.
- Support modern browsers and responsive screen sizes.

## 10. Deployment view

Deployment uses two independent Vercel projects from this monorepo:
- `frontend/`: Vite static build, output `dist/`, with an SPA fallback for React Router.
- `backend/`: Vercel's Express framework runtime uses the default-exported `src/app.js` as one serverless Function. Local `src/server.js` remains the only persistent HTTP listener; it is not imported by the Function.
- PostgreSQL: Neon, using a pooled `DATABASE_URL` for application traffic and a direct `DIRECT_URL` for Prisma migrations.
- Category images: Vercel Blob public objects. Owner-authenticated upload authorization is issued by the backend as a short-lived, path/content/size-scoped presigned URL; the browser sends image bytes directly to Blob.

Set `CORS_ORIGIN` to the actual HTTPS frontend origin (comma-separated exact origins are supported for approved preview domains). The frontend receives only `VITE_API_URL`, the public backend URL. Connect the backend Vercel project to its Blob store so it receives `BLOB_STORE_ID`, `VERCEL_OIDC_TOKEN`, and `BLOB_WEBHOOK_PUBLIC_KEY`; these credentials/configuration remain backend-only. `BLOB_READ_WRITE_TOKEN` is a compatibility fallback for local or external administrative scripts and is not required for Vercel OIDC operations. The API has a stateless `/api/health` check and does not rely on a background process.

Do not run schema migrations from either Vercel build. From a trusted checkout, verify the production Neon host/database and run `npm run prisma:migrate:deploy` from `backend/` with production `DIRECT_URL` and `DATABASE_URL` securely available, then run `npm run prisma:generate`. Never run `migrate reset` for deployment. If existing category images must be migrated, first run `npm run images:migrate-to-blob` as a guarded dry run, then use `--apply` only after confirming `CATEGORY_IMAGE_MIGRATION_DATABASE`, `CATEGORY_IMAGE_MIGRATION_HOST`, the source files, and the intended production database.

Hold validity is based on `expiresAt` and a database-clock check in booking conflict queries. Expired holds are cleaned during later hold requests and hold operations; no interval or minute-based cron is required for correctness. See the deployment handoff in `DEVELOPMENT_PROGRESS.md` for the variable split and manual rollout sequence.

### One-time Neon demonstration Owner bootstrap

The local `npm run db:bootstrap-owner` script remains restricted to
`Playsphereai`. For a separate Neon demonstration database, use
`npm run neon:bootstrap-owner` only after setting `DATABASE_URL`,
`NEON_OWNER_BOOTSTRAP_DATABASE`, `NEON_OWNER_BOOTSTRAP_HOST`, `OWNER_NAME`,
`OWNER_EMAIL`, and `OWNER_PASSWORD` in a trusted local process environment.
The host must be a `.neon.tech` hostname, and both confirmation values must
exactly match the URL. The script verifies the connected database, server
address, port, and TLS status inside a transaction, takes an advisory lock,
and refuses existing Owner or email records without changing them. The
connection URL must specify TLS using `sslmode=require`, `verify-ca`, or
`verify-full`. Do not use this script for `Playsphereai`, the test database,
or the production customer database. Remove the one-time variables after
successful setup.

## 11. Architecture decisions still open

| Decision | Why it is open |
|---|---|
| JWT storage and refresh strategy | Not specified by PRD; security-sensitive |
| Employee permission granularity | PRD says “as permitted” without a permission catalogue |
| API payloads, pagination, versioning | Not prescribed |
| Hosting, backups, monitoring | Provider and operational policy not prescribed |

## 12. Traceability
This architecture supports PRD sections 4–10 and 13–16, especially FR-01–FR-34, BR-01–BR-12, the three core workflows, the stated stack, and the functional/API/database/security acceptance criteria.

## 13. Current delivery and database status

The coordinated booking, staff operations, billing, payments, and reporting
features described above are implemented in the current source tree. The
additive migration `20261203104100_business_hours_guest_booking_session_billing`
and the existing category-image and category-description migrations have not
been applied in this task. Prisma validation/client generation, 52 backend
non-database tests, 29 frontend tests, and the frontend production build passed
on 2026-12-03. Database-backed integration tests were not run because the
required `TEST_DATABASE_URL` and `TEST_DATABASE_HOST` were unavailable; no
database was connected to or modified. At that verification point,
`backend/prisma.config.ts` obtained the Prisma datasource from
`DATABASE_URL`. Current deployment preparation adds `DIRECT_URL` with
backward-compatible fallback to `DATABASE_URL`; test execution retains its
separate exact database-name and host safety guard.

## 14. Customer discovery and operational workflows

Registered customers may store a nullable contact number, normalized on
registration/profile update. OWNER/EMPLOYEE-only search trims input, compares
email case-insensitively, and matches canonical or legacy Bangladesh phone
formats (national leading zero, local digits, or `+880`). Public APIs do not
expose customer or guest lookup. Guest results group saved reservation, hold,
and active/completed session data by recorded identity without creating guest
accounts.

The shared frontend search control uses a non-submit button and intercepts
Enter, so it remains safe inside an enclosing reservation/session form and
does not navigate or refresh the page. Search requests are de-duplicated and
render loading, error, empty, and multiple-result states. Staff select an
identity and eligible reservation instead of typing internal IDs. Payment
lookup returns relevant reservations/sessions and backend-calculated balances;
the browser never calculates payment amounts or allocations. Reservation
eligibility is revalidated by the session service, including confirmed status,
expiry, station match, and absence of an already-linked session. The automatic
session-completion payment handoff remains linked to the completed session.
Guest hold request keys and payment-reference uniqueness protect retries from
creating duplicate holds or payments. The additive
`20261203162500_add_customer_contact_lookup` migration is pending and was not
applied to the main database.
