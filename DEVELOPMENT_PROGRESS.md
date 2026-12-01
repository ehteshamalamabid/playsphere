# PlaySphere Development Progress

## Phase 1 — Backend Foundation

Completed:
- Created the separate JavaScript ES-module backend project.
- Added Express, JSON parsing, CORS, environment configuration, health route, and error middleware.
- Added backend Git-ignore rules and a placeholder environment example.

## Phase 2 — PostgreSQL and Prisma Integration

Completed:
- Configured Prisma ORM 7 with the PostgreSQL driver adapter.
- Added the JavaScript ES-module Prisma client instance.
- Modeled the documented core entities and relationships.
- Created and inspected the initial migration.
- Applied the migration to the PostgreSQL database.
- Added `npm run db:check` for a safe database verification.

### Remaining decisions — outside the approved Phase 7 payment policy
- Exact user registration fields and owner bootstrap process.
- Employee permission granularity.

## Phase 3 — Authentication and User Management

Implemented:
- Customer-only public registration and email/password login.
- bcrypt password hashing; hashes are omitted from API responses.
- HS256 JWT access tokens with configurable expiry and a required 32-character secret.
- Middleware that verifies JWTs and checks the account's current active status in the database.
- Owner-only employee creation, listing, updates, and activation/deactivation.
- Authenticated own-account viewing and updates; password changes require the current password.
- Protected routes return consistent JSON errors and reject role-inappropriate access.

Authentication endpoints:
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/users/me`
- `PATCH /api/users/me`
- Owner only: `GET /api/users/employees`, `POST /api/users/employees`,
  `PATCH /api/users/employees/:id`, `PATCH /api/users/employees/:id/status`

Set `JWT_SECRET` to a random secret of at least 32 characters and optionally
configure `JWT_EXPIRES_IN` (defaults to `1h`). The initial Owner account must
be provisioned through a trusted administrative process; public registration
cannot create Owner or Employee accounts.

## Backend Architecture Refactor

Completed:
- Organized the existing authentication and user-management implementation into feature modules under `backend/src/app/modules/`.
- Moved configuration, Prisma client setup, middleware, health routing, and shared utilities under `backend/src/app/`.
- Kept JavaScript ES modules, Express, the PostgreSQL driver adapter, and all existing API paths and response behavior.
- Split the existing Prisma schema into `backend/prisma/schema/` with the generator/datasource, enums, and existing models separated by file.
- Updated Prisma 7 configuration to discover the schema directory.
- Preserved the existing initial migration and migration lock; no migrations were generated or applied, and no database data was modified.
- Added no dependencies and did not scaffold unimplemented station, reservation, gaming-session, or payment APIs.

Validation executed:
- `npx prisma validate` — passed; all schemas in `prisma/schema` are valid.
- `npx prisma generate` — passed with Prisma 7.10.1.
- `npm run db:check` — passed; connected to PostgreSQL and verified six core tables and eleven foreign-key constraints.
- JavaScript syntax check — passed for all 22 source and test JavaScript files.
- Local server smoke check — passed: health endpoint returned 200, login for a nonexistent account returned 401, and unauthenticated `GET /api/users/me` returned 401.
- `npm test` — passed; one authentication, protected-route, role, and employee-lifecycle test passed.

Implementation note:
- The existing validation implementation was retained without deleting or duplicating it. `user.validations.js` re-exports the existing account/employee validators for the user module; a future isolated cleanup can split shared validation logic if it can be done without changing behavior.

## Phase 4 - Station Categories and Stations

Implemented:
- Added separate `stationCategory` and `station` modules with route, controller, service, and validation files.
- Added authenticated category and station reads; all management writes require the Owner role.
- Added category creation, listing/filtering, single-category reads, updates, and active/inactive status changes.
- Added station registration, listing/filtering by category and status, single-station reads, information updates, and operational-status changes.
- Validated positive decimal-string rates at the existing `Decimal(12,2)` precision and passed monetary values to Prisma as `Prisma.Decimal`.
- Enforced unique station numbers through the existing database constraint and mapped duplicate errors to HTTP 409.
- Required stations to reference an existing active category. Category deactivation does not delete associated stations.
- Prevented direct assignment of `IN_USE`; the gaming-session workflow must own that transition. Status changes are rejected while a station has an active session.
- Used existing station/category deactivation fields and status values; no reservation, gaming-session, payment, or frontend workflows were added.
- Did not add a category-name uniqueness rule: the PRD does not require it, and Schema.md describes it only as a suggested safeguard.
- Did not add employee management permissions. The PRD leaves these configurable/"as permitted", but no employee permission configuration exists; station and category writes therefore fail closed to Owner-only.

API endpoints:
- `GET /api/categories?isActive=true|false`, `GET /api/categories/:id`
- Owner: `POST /api/categories`, `PATCH /api/categories/:id`, `PATCH /api/categories/:id/status`
- `GET /api/stations?categoryId=<id>&status=AVAILABLE|IN_USE|MAINTENANCE|INACTIVE`, `GET /api/stations/:id`
- Owner: `POST /api/stations`, `PATCH /api/stations/:id`, `PATCH /api/stations/:id/status`
- There is no physical-delete endpoint. Set `isActive: false` for a category or `status: "INACTIVE"` for a station to retain related history.

Database and migration:
- No Prisma model or migration changes were necessary; the existing schema already defines category rates as `Decimal(12,2)`, unique station numbers, station status/deactivation, and restrictive station history relations.
- No migration was generated/applied, no database reset was run, and no records were deleted.
- Backend package and installed Prisma CLI/client are `7.10.1` (`^7.10.1` in package.json). Run Prisma commands from `backend/`; running `npx prisma` at the repository root can fetch an unrelated CLI version.

Validation executed:
- From `backend/`, `npm test` - passed: 2 tests, 0 failures (authentication/user lifecycle and category/station management).
- From `backend/`, `npx prisma validate` - passed; multi-file schema valid with Prisma 7.10.1.
- `npm ls prisma @prisma/client --depth=0` - confirmed `prisma@7.10.1` and `@prisma/client@7.10.1`.
- JavaScript syntax checks and `git diff --check` - passed.

Manual API smoke test:
1. Configure the existing backend environment, start PostgreSQL and the API from `backend/`, and log in using a provisioned Owner account to obtain a bearer token.
2. With the Owner token, `POST /api/categories` with `{"name":"Standard PC","baseHourlyRate":"10.50"}`; expect 201 and a decimal string in the response.
3. Use its category ID in `POST /api/stations` with `{"stationNumber":"PC-01","categoryId":"<category-id>"}`; expect 201. Repeat with `PC-01`; expect 409.
4. `GET /api/stations?categoryId=<category-id>&status=AVAILABLE`; expect the station. `PATCH /api/stations/<station-id>/status` with `{"status":"MAINTENANCE"}`; expect 200, then try `{"status":"IN_USE"}`; expect 409.
5. Try a category/station write using an Employee token; expect 403. Try any API read without a token; expect 401.

## Phase 5 - Reservation Management

Implemented on 2026-11-25 under the approved Phase 5 policies.

Implemented behavior:
- Reservations are created as `CONFIRMED`; accepted status values are `CONFIRMED`, `CANCELLED`, `COMPLETED`, and `NO_SHOW`. Only confirmed reservations block availability. Phase 5 exposes only the `CONFIRMED -> CANCELLED` transition.
- Customers can create, list, read, and cancel only their own reservations. Employees and Owners can view all operational reservations, create for an active registered customer or as a guest, and cancel future confirmed reservations.
- Guest reservations require `guestName`; `guestContact` is optional. Guest details are returned only to Employees and Owners. Guests do not receive user accounts. The approved 12-month retention guidance is documented; no automatic deletion is implemented.
- Reservations require a future `startAt`, an explicit-timezone ISO-8601 value, `endAt > startAt`, and a duration from 30 minutes through 5 hours. Inputs are normalized to UTC instants and responses serialize UTC ISO strings. PostgreSQL `TIMESTAMP(3)` values use UTC by convention; clients should display café-local times in `Asia/Dhaka`.
- Reservation creation locks the corresponding PostgreSQL `Station` row with `SELECT ... FOR UPDATE`, checks station state and confirmed-reservation overlap using half-open interval semantics, and inserts within the same transaction. This serializes competing reservation requests. `AVAILABLE` stations accept non-conflicting reservations; `MAINTENANCE` and `INACTIVE` reject them.
- An `IN_USE` station accepts a future reservation only if exactly one active gaming session exists, its `estimatedEndAt` is a valid future instant, and the requested start is at or after the estimate. Missing, stale, or ambiguous estimates fail closed. Reservations are checked for confirmed overlap as well.
- Guest and reservation history is preserved; cancellation updates status and `cancelledAt` without deleting records. Availability checks are informational; reservation creation repeats all checks transactionally.

API endpoints (authentication required):
- `POST /api/reservations`: Customer body `{ "stationId", "startAt", "endAt" }`; Employee/Owner body adds exactly one of `customerId` or `guestName` (with optional `guestContact`).
- `GET /api/reservations?status=CONFIRMED|CANCELLED|COMPLETED|NO_SHOW`: customer results are always scoped to their account; Employees/Owners can list operational history.
- `GET /api/reservations/:id`: customers can read only their own; Employees/Owners can read any reservation.
- `GET /api/reservations/availability?stationId=...&startAt=...&endAt=...`: authenticated availability check. It does not hold a reservation or replace the transactional check at creation.
- `POST /api/reservations/:id/cancel`: Customer can cancel only their own future confirmed reservation; Employee/Owner can cancel any future confirmed reservation. No cancellation requests or approval workflow.

Gaming-session integration and Phase 6 boundary:
- Added nullable `estimatedEndAt DateTime?` to the existing `GamingSession` model; it remains associated with the session, not the station. Existing rows remain null until a future session workflow sets an estimate.
- Migration `20261125140826_add_estimated_end_at` was generated and applied to the configured local PostgreSQL database. SQL:
  ```sql
  ALTER TABLE "GamingSession" ADD COLUMN "estimatedEndAt" TIMESTAMP(3);
  ```
  This additive change does not backfill or delete data. No existing migration was edited, and no database reset was run.
- No gaming-session service exists in this backend, and none was implemented in Phase 5. Phase 6 must use the same station-row lock when starting/extending sessions and reject any estimate extension that conflicts with a confirmed reservation before updating the estimate.

Files created/modified for Phase 5:
- Modified `backend/src/app.js` to mount the reservation router.
- Modified `backend/prisma/schema/gaming-session.prisma`; added migration directory `backend/prisma/migrations/20261125140826_add_estimated_end_at/`.
- Created `backend/src/app/modules/reservation/reservation.route.js`, `reservation.controller.js`, `reservation.services.js`, and `reservation.validations.js`.
- Created `backend/test/reservation.integration.test.js` and `backend/test/reservation-validation.test.js`.
- Updated this progress document. Existing Phase 4 station/category changes were preserved.

Validation executed from `backend/`:
- `npx prisma validate` — passed; multi-file schema valid.
- `npx prisma generate` — passed with Prisma 7.10.1.
- Prisma migration status — passed; 2 migrations found and database schema up to date.
- `node --test` — passed: 4 tests, 0 failures. Includes PostgreSQL-backed reservation creation, employee and guest flows, guest privacy/no guest account, ownership restrictions, station/session estimate eligibility, confirmed conflicts, non-blocking completed/no-show records, cancellation, retained history, and simultaneous conflicting requests (one 201, one 409), plus existing authentication and Phase 4 regression tests.
- JavaScript syntax checks — passed for changed application and test files.
- `git diff --check` — passed.

Manual API testing:
1. Start PostgreSQL and the backend from `backend/`, then authenticate as an existing Customer, Employee, or Owner to get a bearer token.
2. As a Customer, `POST /api/reservations` with `{"stationId":"<available-station-id>","startAt":"<future ISO-8601 timestamp with Z or offset>","endAt":"<30-minute-later ISO-8601 timestamp>"}`. Expect 201 and `CONFIRMED`.
3. Repeat the same overlapping interval for that station; expect 409. `GET /api/reservations/availability` with the same station and interval should report `available: false`.
4. As an Employee/Owner, create a registered-customer reservation by adding `customerId`, or a guest reservation with `guestName` and optional `guestContact`. Expect 201. Verify a Customer cannot read that guest reservation and an Employee/Owner can.
5. Test `MAINTENANCE`/`INACTIVE` stations (409). For `IN_USE`, verify missing/stale estimates and starts before the estimate are rejected, while a start exactly at a valid future `estimatedEndAt` is accepted if no confirmed reservation overlaps.
6. Cancel a future confirmed reservation with the correct role; expect `CANCELLED`. Verify another Customer receives 404, repeated cancellation receives 409, and the cancelled record remains in reservation history.

Remaining issues:
- No Phase 5 policy blockers remain. Guest data retention is a documented manual process; automatic deletion was intentionally not added.
- Session estimate extension conflict prevention was deferred to Phase 6 and is implemented in the session module using the shared Station lock. PostgreSQL integration verification passed after the Phase 6 migration was approved and applied.

## Phase 6 - Gaming Session Management

Status: implementation and migration `20261125143437_add_session_duration_and_uniqueness` applied and verified on 2026-11-25. The five source documents and current backend/schema were reread and inspected before implementation. Do not proceed to Phase 7.

Approved policies:
- Calculate actual elapsed session time from `GamingSession.startAt` to `endAt` (the existing fields corresponding to started/ended times). Bill proportionally by minute with no minimum duration; store elapsed duration in minutes. Calculate money with Prisma Decimal, snapshot the rate at start, use BDT, and round final charges to two decimal places. Example: 45 minutes at BDT 120/hour is BDT 90.
- Use `Station.hourlyRateOverride` when present; otherwise use `StationCategory.baseHourlyRate`. Later price changes do not affect an active session.
- Guest session information follows Phase 5: required `guestName`, optional `guestContact`, no guest User account, accessible only to Owner/Employee, retained for 12 months under the approved manual process. Do not add automatic deletion.
- Session start requires `estimatedEndAt` later than current UTC time and later than the server-recorded start time. It may be revised while active. Updates use the same Station row lock as reservation creation and must not overlap another `CONFIRMED` reservation.
- Reservation-based sessions reference their reservation; walk-in sessions may omit it and must not create/change reservations. Starting a linked session leaves its reservation `CONFIRMED`; successful session completion changes a still-confirmed linked reservation to `COMPLETED`. A reservation may be linked to at most one session.
- Owner and Employee may start, view, update estimates, and complete sessions. Customers cannot manage sessions or view guest information.

Schema assessment and planned migration:
- Existing fields already support start/end timestamps, `estimatedEndAt`, the `ACTIVE`/`COMPLETED` lifecycle, customer/guest identity, `appliedHourlyRate Decimal(12,2)`, `totalCharge Decimal(12,2)`, `reservationId`, and staff audit relations. `Station` and `StationCategory` already store their rates as Prisma Decimal. The Phase 5 estimate migration is already applied; no repeat change is needed for `estimatedEndAt`.
- Added nullable `durationMinutes Decimal(12,6)` while retaining existing `durationSeconds` for compatibility/history. The migration backfills minutes from any existing seconds; new completions store minutes. Charges use exact elapsed milliseconds rather than rounded stored minutes.
- Changed nullable `reservationId` to unique, changed `Reservation.sessions` to optional one-to-one `session`, and changed the FK deletion behavior to `Restrict` so a linked reservation cannot be removed and detached from session history. PostgreSQL permits multiple NULLs in a unique index, preserving walk-ins while enforcing one session per reservation.
- Added a PostgreSQL partial unique index on `GamingSession.stationId` for `ACTIVE` sessions. This complements the application transaction lock and prevents duplicate active sessions at the database level.
- Preflight against the configured PostgreSQL database returned zero duplicate active sessions, zero duplicate non-null reservation links, zero session rows, and zero non-null legacy durations. No data was modified by preflight.
- Migration `20261125143437_add_session_duration_and_uniqueness` was generated using Prisma schema diff plus the duration backfill and partial unique index. Exact SQL:
  ```sql
  -- Generated by Prisma Migrate diff, with an additive duration backfill and
  -- a PostgreSQL partial unique index for active station sessions.

  -- DropForeignKey
  ALTER TABLE "GamingSession" DROP CONSTRAINT "GamingSession_reservationId_fkey";

  -- DropIndex
  DROP INDEX "GamingSession_reservationId_idx";

  -- AlterTable
  ALTER TABLE "GamingSession" ADD COLUMN "durationMinutes" DECIMAL(12,6);

  -- Preserve existing duration history in the new unit.
  UPDATE "GamingSession"
  SET "durationMinutes" = "durationSeconds"::DECIMAL / 60
  WHERE "durationSeconds" IS NOT NULL;

  -- CreateIndex
  CREATE UNIQUE INDEX "GamingSession_reservationId_key"
  ON "GamingSession"("reservationId");

  -- Enforce one active session per station, including writes outside the API.
  CREATE UNIQUE INDEX "GamingSession_one_active_per_station_key"
  ON "GamingSession"("stationId")
  WHERE "status" = 'ACTIVE';

  -- AddForeignKey
  ALTER TABLE "GamingSession"
  ADD CONSTRAINT "GamingSession_reservationId_fkey"
  FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
  ```
- Effects: adds and backfills nullable duration minutes without removing `durationSeconds`; replaces the non-unique reservation lookup index with a unique index; creates the active-session partial unique index; and prevents deletion of linked reservations. Existing migration files and records remain intact. Applied with `npx prisma migrate deploy` after approval on 2026-11-25; no reset was run.
- No other model changes were needed: `estimatedEndAt`, `appliedHourlyRate`, `totalCharge`, reservation status string, and `ACTIVE`/`COMPLETED` session statuses already support the approved behavior.

Implemented API (all endpoints require authentication; OWNER/EMPLOYEE only):
- `POST /api/sessions`: start a session. Require `stationId` and explicit-timezone future `estimatedEndAt`, plus either `customerId` or required `guestName`/optional `guestContact` for a walk-in; reservation-based sessions provide `reservationId` and derive identity from the matching confirmed reservation.
- `GET /api/sessions/active`: list active operational sessions.
- `GET /api/sessions/history`: list completed/history records with supported operational filters.
- `GET /api/sessions/:id`: view a session, including its linked reservation and final charge when completed.
- `PATCH /api/sessions/:id/estimated-end`: update an active session's estimate.
- `POST /api/sessions/:id/complete`: complete an active session and calculate duration/charge.
- Session timestamps are accepted as ISO-8601 with an explicit timezone, normalized/stored as UTC, and returned as UTC ISO strings; café-local display remains `Asia/Dhaka`. Charge values are BDT decimal strings.

Implementation details:
- Added the `gamingSession` route, controller, service, validation, and billing modules; mounted `/api/sessions` and reused shared auth/authorization, validation middleware, error handling, Prisma, and response conventions.
- Extracted the Station-row `FOR UPDATE` query to `backend/src/app/lib/stationLock.js`; reservation creation and session start, estimate updates, and completion use the same helper.
- Start validates an available station, active registered customer or guest identity, or a confirmed reservation matching the station. It checks projected overlap against confirmed reservations (excluding its linked reservation), snapshots the configured override/base rate, creates the session, and updates station state to `IN_USE` in one transaction.
- Estimate updates lock the same station, require an active session and a future time later than session start, reject confirmed-reservation overlap, and only update `estimatedEndAt`.
- Completion calculates duration from UTC start/end timestamps, stores Decimal minutes and BDT charge, marks the session complete, transitions its linked confirmed reservation to `COMPLETED`, and releases the station in the same transaction. Walk-in sessions do not create or alter reservations. No payment or guest cleanup workflow was added.
- Extracted shared request identity/timestamp validation for reservation and session modules without changing Phase 5 validation behavior.
- Session and reservation history is retained; guest details are only returned through Owner/Employee-protected session endpoints.

Automated tests:
- Registered-customer and guest session starts; guest requires name, optional contact, no User creation, and guest data hidden from customers.
- OWNER/EMPLOYEE access and CUSTOMER/unauthenticated denial; invalid station/customer/reservation references and unsupported station statuses.
- Start sets station `IN_USE`; duplicate and concurrent starts yield one active session; completion stores `endAt`, duration in minutes, final charge, `endedById`, and restores station availability.
- Billing examples including 45 minutes × BDT 120/hour = BDT 90, fractional-minute actual duration, final two-decimal rounding, override/base-rate selection, and rate snapshot unaffected by later rate changes.
- Required/future `estimatedEndAt`, valid updates, stale/invalid timestamps, and update rejection on confirmed-reservation overlap.
- Reservation link identity/station/status validation, one-session-per-reservation, reservation unchanged at start and completed atomically on session completion; walk-in completion leaves reservations unchanged.
- PostgreSQL concurrency tests for session start/update versus reservation creation, proving the shared station lock and confirmed-reservation invariant.
- `npx prisma validate` — passed.
- `npx prisma generate` — passed with Prisma 7.10.1.
- `node --test` — 12 passed, 0 failed, 0 skipped. This includes Phase 5 and Phase 6 PostgreSQL integration and concurrency tests.
- Migration status — 3 migrations found; database schema is up to date.
- Migration preflight — before application: no duplicate active sessions or reservation links; 0 gaming sessions and 0 legacy duration values to backfill. After integration tests: no duplicate active sessions or reservation links; test fixtures cleaned up.
- Database schema verification — `durationMinutes` is nullable `numeric(12,6)`; `durationSeconds` remains; the reservation unique index and active-session partial unique index exist; the reservation FK uses `ON DELETE RESTRICT`; the migration is recorded as successfully applied.
- JavaScript syntax checks — passed for changed application and test files.
- `git diff --check` — passed.

Remaining issues:
- Six decimal places represent minute duration from millisecond timestamps; monetary calculations use exact elapsed milliseconds and round only the final amount.
- Payments are specified and implemented separately in Phase 7 below.
- The PostgreSQL driver emitted a non-fatal `client.query()` concurrency deprecation warning during integration tests; all tests passed.

### Phase 6 pricing audit follow-up — reservation price locks

Implemented on 2026-11-25 under the approved pricing requirements:
- New reservations snapshot `Station.hourlyRateOverride ?? StationCategory.baseHourlyRate` and calculate `estimatedCost` as Decimal hourly rate times elapsed reservation milliseconds divided by milliseconds per hour, rounded to the existing BDT `Decimal(12,2)` monetary precision.
- Reservation creation locks the Station row and the applicable StationCategory row (`FOR SHARE`) in the same PostgreSQL transaction before reading rates and inserting the reservation. Station override updates and category-rate updates therefore serialize against the snapshot.
- Reservation reads return `hourlyRateSnapshot` and `estimatedCost`. Rate changes do not update these stored values.
- A reservation-linked session inherits the reservation's saved rate. A legacy reservation with a null/missing/invalid snapshot fails closed with HTTP 409; session creation never substitutes the current station/category rate.
- Walk-in sessions continue to snapshot the current override/category rate at session start. Session completion continues billing from `GamingSession.appliedHourlyRate`.
- Added integration coverage for override/category snapshot and estimate math, later rate changes, reservation-linked rate inheritance, walk-in current-rate selection, completion billing from the stored session rate, and legacy reservations without a snapshot.

Schema/migration:
- Added nullable `Reservation.hourlyRateSnapshot Decimal(12,2)` and `Reservation.estimatedCost Decimal(12,2)`.
- Migration `20261125150300_add_reservation_price_snapshot` is additive and was applied with Prisma 7.10.1 `npx prisma migrate deploy` after approval:
  ```sql
  -- Add nullable pricing snapshots. Existing reservations remain NULL because
  -- their historical rates and estimates cannot be reliably reconstructed.
  ALTER TABLE "Reservation"
  ADD COLUMN "estimatedCost" DECIMAL(12,2),
  ADD COLUMN "hourlyRateSnapshot" DECIMAL(12,2);
  ```
- Preflight on the configured PostgreSQL database found 0 reservations and 0 confirmed reservations. No historical pricing is backfilled or guessed. If legacy rows exist in another deployment, their new fields remain NULL; they stay viewable, but cannot start a reservation-linked session until handled by an approved process.
- Post-application schema verification confirmed both fields as nullable PostgreSQL `numeric(12,2)` and the migration as successfully applied. Prisma reports all four migrations applied and the schema up to date.

Validation:
- `npx prisma validate` and `npx prisma generate` — passed with Prisma 7.10.1.
- `node --test` after migration — 14 passed, 0 failed, 0 skipped. Phase 5 and Phase 6 PostgreSQL integration/concurrency tests executed, including reservation pricing and linked-session rate inheritance.
- JavaScript syntax checks and `git diff --check` — passed.
- Tests emitted the existing non-fatal `node-postgres` concurrent `client.query()` deprecation warning; all tests passed.
### Phase 7 — Payment Management

Status: Implemented and verified by PostgreSQL integration tests on the isolated `playsphere_phase7_test` database. The additive migration remains pending on the Playsphereai development database.

Implemented in source:
- Temporary reservation holds are a separate lifecycle, use the stored reservation-rate estimate for the 30% advance, and expire at `createdAt + 10 minutes`.
- Customers submit online references; staff verification locks the hold/payment, allocates the advance, and only then creates a confirmed reservation. Late payments remain preserved; another reservation requires recorded customer consent.
- Staff manual payments are restricted to completed sessions. Allocation, refund, cancellation, no-show forfeiture, aggregate-status calculation, ownership checks, and audit records are implemented.
- Customer reservation creation now follows the hold/payment workflow; staff-operated reservation creation remains available.
- Migration `20261130184215_add_phase7_payments` is applied on `playsphere_phase7_test` and remains unapplied on the development database.

Earlier validation against the development database, before the separate test database was prepared:
- `npx prisma validate`, `npx prisma generate`, JavaScript syntax checks, and `git diff --check` passed.
- `npm test`: 21 passed, 0 failed, 1 explicitly skipped, 0 cancelled. The gaming-session PostgreSQL regression/concurrency test passed. The reservation/payment integration test is skipped with the reason that Phase 7 columns are pending; its source now covers the hold, exact expiry length, reference submission, and verified-confirmation path but has not executed.
- Read-only preflight: 0 payments, 0 reservations, 0 gaming sessions, 0 duplicate method/reference groups, 0 legacy payments without a session target, and 0 unsupported payment methods. The four Phase 1–6 migrations are applied; Phase 7 is pending.

Pre-rollout gate:
- The development database has not been migrated or modified as part of this verification. Applying the migration there remains a separate operational decision.
- Passing isolated test-database integration tests does not establish production rollout readiness.

### Phase 7 remediation follow-up — 2026-11-30

Implemented source/test/documentation fixes identified by the read-only approval audit:
- Reservation integration cleanup now deletes payment actions, refunds, allocations, payments, sessions, holds, and reservations in foreign-key-safe order; dependent financial records are removed before their targets, and holds are removed before reservations.
- Customer-submitted hold payment references reject `CASH` with HTTP 400 in both request validation and the service. CASH remains an accepted method for staff-recorded manual payments.
- `markNoShow` now checks for an active linked gaming session after acquiring the shared Station lock and rejects the transition with HTTP 409 before changing the reservation or payment history.
- Integration test sources now cover the active-session/no-show conflict and successful session completion after rejection. The Phase 7 reservation/payment integration test source now includes concurrent/duplicate verification, rejected proof, duplicate references, exact hold duration and expiration, late-payment consent/application, customer and guest privacy, cancellation/no-show forfeiture, café cancellation refund, staff CASH recording, multiple payments, balance/status calculations, overpayment/refund limits, idempotent and concurrent refunds, concurrent hold creation, and cleanup.
- PRD §13.3, Plan §9, and Schema §10 now distinguish approved policies, implemented source, pending database integration verification, and future gateway/notification work. Stale payment-policy decisions in the Schema sketch were also corrected.

Validation from `backend/` at that point in the remediation:
- `npx prisma validate` — passed, exit 0.
- `npx prisma generate` — passed with Prisma 7.10.1, exit 0.
- `npx prisma migrate status` — Phase 7 migration remains pending, exit 1 as expected; no migration was applied.
- `npm test` — 22 passed, 0 failed, 1 explicitly skipped, 0 cancelled, exit 0. The gaming-session PostgreSQL integration test passed, including the no-show/session-completion regression. The reservation/payment PostgreSQL integration test remains skipped because the Phase 7 columns are not present; its new payment workflows have not executed against PostgreSQL.
- `git diff --check` — passed, exit 0; only existing LF/CRLF warnings were printed.
- Read-only post-test counts: 0 Payment, 0 Reservation, and 0 GamingSession rows; the gaming-session integration fixtures were cleaned up.

Verification gate at that point:
- Staff CASH recording, cleanup against the new foreign keys, and the payment/refund/hold PostgreSQL scenarios were implemented in test source but had not yet run because the test database was not yet migrated. The Phase 7 migration remained unapplied on the development database.

### Phase 7 controlled-test hardening — latest verification

Implemented:
- Added an explicit `TEST_DATABASE_URL` configuration. PostgreSQL integration tests import a shared guard that rejects missing or non-test database names, sets `DATABASE_URL` from the test-only URL before importing Prisma, and verifies `current_database() = 'playsphere_phase7_test'` before any fixture setup or cleanup.
- `npm test` now runs only `*.test.js` test files through a guarded runner. Direct execution of either PostgreSQL integration test also imports the database guard and cannot fall back to `DATABASE_URL`.
- Added `.env.test.example` as a safe template; no secret-bearing `.env.test` was created. The existing development `.env` was not changed.
- Reservation cancellation now locks Station then Reservation and rejects with HTTP 409 while a linked GamingSession is active. Session start, estimate updates, and completion use Station → Reservation → Session locking; payment target operations use Station → Reservation → Session → Payment. Hold-only payment work uses Hold → Payment, with multi-hold expiration locks sorted deterministically.
- PostgreSQL deadlock (`40P01`), serialization (`40001`), and Prisma transaction-conflict (`P2034`) errors are mapped to a retryable HTTP 409 without exposing SQL details.
- Added PostgreSQL regression coverage for cancellation rejection with an active session, successful completion after rejection, racing cancellation against completion, racing a refund against session completion, and reusing an expired hold's exact time slot.

Verification:
- `npx prisma validate` — passed, exit 0.
- `npx prisma generate` — passed with Prisma 7.10.1, exit 0.
- Database-independent tests — 23 passed, 0 failed, 0 skipped, exit 0.
- `npm test` — 25 passed, 0 failed, 0 skipped, 0 cancelled, exit 0, with both PostgreSQL integration tests executing against the guarded `playsphere_phase7_test` database.
- Read-only post-test verification confirmed all five migrations, including Phase 7, are applied on `playsphere_phase7_test`; Payment, Reservation, GamingSession, ReservationHold, PaymentRefund, and PaymentAction fixture counts were all zero after cleanup.
- The database guard was also verified to reject a missing `TEST_DATABASE_URL` before Prisma import or fixture access. `git diff --check` is recorded after the final verification pass.
- The existing PostgreSQL driver concurrent-query deprecation warning remains non-fatal. The auth test also logs its expected invalid-JWT configuration error while passing its assertion.

Database status:
- Development database `Playsphereai`: Phase 7 migration remains pending; no migration, reset, or database write was performed there.
- Test database `playsphere_phase7_test`: Phase 7 migration was already applied before this task; test runs created and cleaned up isolated fixtures only.
