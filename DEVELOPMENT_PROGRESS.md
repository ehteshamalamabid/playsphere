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

## Phase 8.1 — Frontend Foundation and Design System

Status: Implemented as a standalone React/Vite application in `frontend/`.

Implemented:
- Added a Vite React app using JavaScript ES modules, React Router, Axios, and React Context. No backend code, Prisma schema, migration, or existing documentation other than this progress record was changed.
- Added a responsive, restrained visual foundation with shared CSS variables, keyboard-visible focus, labeled inputs, validation/error/loading states, and a text-based PlaySphere identity.
- Added a centralized Axios client configured with `VITE_API_BASE_URL`, bearer authorization from session-scoped browser storage, and normalized API/network error messages.
- Added login validation matching backend email/password constraints, disabled/loading submit state, backend error display, logout, session revalidation, and protected route foundations.
- Added role-aware landing routing for the backend roles `OWNER`, `EMPLOYEE`, and `CUSTOMER`. The shell contains no fabricated dashboard figures or operational data.
- Customer registration was not part of Phase 8.1; see Phase 8.2 for the later customer registration flow. No password-reset endpoint or UI was added.

Authentication integration:
- `POST /api/auth/login` sends `{ "email", "password" }`; the frontend consumes the backend's `{ "status": "success", "data": { "user", "token" } }` response.
- `GET /api/users/me` revalidates the current bearer token and returns `{ "status": "success", "data": { "user" } }`.
- Authenticated API requests use `Authorization: Bearer <token>`. Invalid credentials surface the backend's `401` message, `Invalid email or password`.
- The access token is stored in `sessionStorage` to limit persistence to the current browser tab session. This is not XSS protection: JavaScript executing in the origin can read it. The backend does not expose a logout or refresh-token endpoint; sign-out clears the local token.
- `frontend/.env.example` documents the frontend API base URL; it contains no credentials.

Verification:
- `npm install` completed in `frontend/`; dependencies are React 18, React DOM, React Router 7, Axios, Vite, and the Vite React plugin. `npm audit` reports zero vulnerabilities.
- `npm run build` passed with Vite.
- The Vite development server loaded the login page in the browser. At a 390px viewport, the page had no horizontal overflow.
- A request with invalid credentials was sent to the running backend; the frontend displayed its actual `401` response message, `Invalid email or password`.
- An unauthenticated browser request to `/owner` redirected to `/login`.
- Browser checks using the backend's documented login/profile response shape routed `OWNER`, `EMPLOYEE`, and `CUSTOMER` users to `/owner`, `/employee`, and `/customer` respectively, and rejected a `CUSTOMER` request to `/owner`.
- Worktree verification showed only this progress document and new `frontend/` files changed; no backend source or migration files were modified.

Verification limitation:
- The local backend process did not have a valid `JWT_SECRET`, so successful API login and revalidation of a real authenticated account could not be exercised in this environment. No known Owner or Employee credentials were available. Role checks were verified against contract-shaped authenticated responses; successful login requires the backend's documented JWT configuration and a provisioned account.

## Development Owner Account Bootstrap

Implemented:
- No suitable seed/bootstrap script existed. Added `backend/src/scripts/bootstrap-owner.js` and the `npm run db:bootstrap-owner` command.
- The script accepts `OWNER_EMAIL` and `OWNER_PASSWORD` from the process environment; optional `OWNER_NAME` defaults to `PlaySphere Owner`. It uses the existing registration validator and exact `hashPassword` bcrypt helper (12 salt rounds), and writes only the first active `OWNER` user.
- It refuses any non-development `NODE_ENV`, any database URL except the exact `Playsphereai` database, and explicitly refuses `playsphere_phase7_test`. After connecting, it checks `current_database()` again before any write.
- The create operation uses a PostgreSQL transaction advisory lock to serialize concurrent bootstrap invocations. Existing OWNER accounts and duplicate email addresses are refused; the script never updates or promotes an existing account. Resolve existing access through an authorized administrative process; this script does not reset passwords.
- No auth route or behavior, Prisma schema, migration, test database, or payment/reservation/session data was changed.

Run these commands from the project root in PowerShell to create the account. The password is prompted securely instead of being typed into the command history:

```powershell
Set-Location '.\backend'
$env:OWNER_EMAIL = Read-Host 'Owner email'
$secureOwnerPassword = Read-Host 'Owner password' -AsSecureString
$ownerPasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureOwnerPassword)
try {
    $env:OWNER_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ownerPasswordPointer)
    npm run db:bootstrap-owner
    if ($LASTEXITCODE -ne 0) { throw 'Owner bootstrap failed; see the message above.' }
}
finally {
    Remove-Item Env:OWNER_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:OWNER_EMAIL -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ownerPasswordPointer)
    Remove-Variable secureOwnerPassword, ownerPasswordPointer -ErrorAction SilentlyContinue
}
```

The script loads `backend/.env`, requires its `DATABASE_URL` to target the development database `Playsphereai`, and requires development mode. It prints no password or connection URL. If an OWNER already exists, use that account or resolve access separately rather than rerunning the bootstrap.

Validation:
- `node --test test/bootstrap-owner.test.js` — 4 passed, covering bcrypt hashing/OWNER assignment, duplicate refusal, test-database refusal before connecting, and environment/database guards.
- `npx prisma validate` — passed; no schema changes or migration commands were run.
- The CLI safety test supplied `playsphere_phase7_test` as `DATABASE_URL` and confirmed refusal before any database connection; its synthetic credentials were absent from output.
- `npm run db:bootstrap-owner` with the configured development `.env` but no `OWNER_EMAIL`/`OWNER_PASSWORD` stopped at validation before loading Prisma. The bootstrap was not run with real credentials and no database records were changed.

## Phase 8.2 — Public Customer Registration

Implemented:
- The backend already provided `POST /api/auth/register`; it validates only `name`, `email`, and `password`, always assigns `CUSTOMER`, hashes with the existing password utility, rejects duplicate emails, and returns a public user without the password hash. No auth behavior or backend service code needed to change.
- Expanded the in-memory auth API test to cover invalid registration input, OWNER and EMPLOYEE role injection, duplicate email handling, the CUSTOMER role, and omission of the password hash.
- Added a responsive customer registration page at `/register`, a Create account link on login, required name/email/password fields, client-only password confirmation, validation, loading and request-error states, and a success notice after returning to login.
- The frontend sends registration through the centralized Axios client to `/api/auth/register`. It intentionally does not store the registration response token or authenticate the new account; the customer signs in through the existing login flow.
- No migration, payment/reservation/session/station functionality, account records, or Owner bootstrap behavior was changed.

Verification:
- `node --test test/auth.test.js` — passed; registration and auth integration assertions passed using the in-memory Prisma test double. The expected missing-JWT-secret error is logged by an existing negative test.
- `npm run build` in `frontend/` — passed.
- The Vite server returned HTTP 200. Browser checks confirmed password mismatch blocks submission, a mocked successful registration redirects to login with a confirmation message, a mocked 409 displays the backend message, and the request contains only `name`, `email`, and `password`; the returned token was not persisted. At a 390px viewport, the registration form rendered without horizontal overflow.
- No real Customer or Owner account was created.

## Owner Bootstrap P2010 Diagnostic and Fix

Investigation:
- `bootstrap-owner.js` uses two raw SQL queries: a `current_database()` read-only guard, and a transaction-scoped `pg_advisory_xact_lock` used to serialize owner creation.
- A guarded, read-only probe confirmed `SELECT current_database()` succeeds on `Playsphereai`. The lock query failed with Prisma `P2010`; metadata was `driverAdapterError.cause.kind = UnsupportedNativeDataType` and `type = void`.
- The lock function itself executes successfully, but `$queryRaw` tries to deserialize its PostgreSQL `void` return value. The adapter reports `Code: N/A`; it supplies neither a PostgreSQL SQLSTATE nor a PostgreSQL statement error message. This is a Prisma result-decoding failure, not a server-side SQL error.

Fix and safety:
- Execute the lock-only `SELECT` with Prisma `$executeRaw`, which does not deserialize the `void` result. A guarded probe confirmed that form succeeds inside a transaction on `Playsphereai`.
- Added sanitized diagnostics that report available PostgreSQL SQLSTATE/message metadata, or explicitly report the unsupported `void` result and absence of a PostgreSQL SQLSTATE. Database URLs, OWNER_PASSWORD, JWT_SECRET, and password-like assignments are redacted; raw Prisma exception messages/stacks are not printed.
- The target database allowlist, test-database refusal, post-connect database identity check, existing Owner/email duplicate refusal, transaction advisory lock, and existing bcrypt password hashing remain intact. No Owner account, database record, schema, or migration was changed.

Validation:
- `node --test test/bootstrap-owner.test.js` — 6 passed, including lock execution method and diagnostic redaction/SQLSTATE coverage.
- `npx prisma validate` — passed.
- `git diff --check` — passed.

## Phase 8.2 — Application Shell and Role-Based Dashboards

Implemented:
- Replaced the temporary role landing view with a shared authenticated application shell: PlaySphere sidebar, role indicator, current page context, profile access, sign-out, active section links, and responsive mobile navigation.
- Added role-specific dashboard navigation and overview pages for `OWNER`, `EMPLOYEE`, and `CUSTOMER`. Owner/Employee dashboards derive station, session, and reservation summaries from API records. The Customer dashboard shows their facilities, upcoming bookings, recent reservation history, and payment activity.
- Added shared page headings, metric cards, data panels, record lists, status pills, and profile presentation. Loading, empty, and per-collection API error states are shown without substituting fabricated business data.
- Added profile details from the authenticated user response. Sign-out clears the existing session token and in-memory user state before routing to login.
- Preserved existing login, customer registration, auth storage, and protected-route behavior. Role routes authorize using the authenticated role; Customers do not call staff-only session endpoints. Customer reservation/payment privacy relies on the existing backend service scoping.
- Corrected the Customer history list so future confirmed bookings appear only in Upcoming, not again in Recent history.
- No dashboard-specific backend endpoint, backend source, schema, migration, or database record was added or changed.

Backend endpoints integrated:
- `GET /api/users/me` — existing authentication restoration and current profile data.
- `GET /api/stations`, `GET /api/categories`, `GET /api/reservations`, and `GET /api/payments` — role-appropriate dashboard collections; the existing backend scopes Customer reservations and payments to that Customer.
- `GET /api/sessions/active` and `GET /api/sessions/history` — requested only for OWNER/EMPLOYEE, matching backend authorization.
- Each collection is loaded independently so an unavailable endpoint is reported in its own dashboard section.

Verification:
- `npm run test` in `frontend/` — passed, 2 tests covering future/upcoming and recent reservation separation.
- `npm run build` in `frontend/` — passed with Vite (126 modules transformed).
- Browser checks used a temporary, local mock API returning the backend response shapes; this was not a real backend integration test. Verified invalid-login error display, login and registration page rendering, unauthenticated redirect, role-specific destinations/navigation, Customer and Employee rejection from unauthorized routes, profile data, logout token/state clearing, staff-only session calls excluded for Customers, populated dashboard data, empty and API-error states, and mobile sidebar behavior.
- Responsive browser checks at 390px, 768px, and 1280px passed; the mobile layout had no horizontal overflow.
- `git diff --check` — passed. No Owner or Customer account was created and no database was accessed or changed.

Limitations and remaining work:
- The backend exposes no Customer-accessible gaming-session history endpoint; the Customer dashboard therefore omits session history and does not call staff-only session APIs.
- This phase adds dashboard summaries and anchor navigation only, not CRUD or transaction flows. Reservation creation/cancellation, station/category management, employee management, session operations, payment workflows, and reports remain separate frontend work.
- `Plan.md` defines one broad React frontend phase and does not define a separate Phase 8.3 breakdown. Before calling the frontend MVP complete, plan and implement the remaining user workflows against their existing API contracts: Owner station/category and employee management; Customer availability and reservation create/cancel; Employee session start/update/completion and payment handling; Owner/Employee operational payment/session views as required; and real-backend end-to-end and role/security regression tests. Deployment remains in Plan.md Phase 11.
- The browser role/API checks were mocked. Successful authentication and data loading against a real backend account remain to be verified with a configured API/JWT and available test accounts.

## Phase 8.3 — Owner Dashboard and Management

Implemented:
- Extended the Owner dashboard with total/active employee counts, station availability/status totals, active sessions, upcoming confirmed reservations, recent payments, and working links to each Owner management page. Counts use existing API responses; no revenue total is invented because the payment records do not provide a net-revenue aggregate.
- Added a responsive, Owner-only Employee Management page to create employee accounts, list/search employees, edit name/email, and activate/deactivate accounts with confirmation. Creation sends only name, email, and password; the existing backend assigns `EMPLOYEE`, hashes the password, and returns a safe public user. The page filters out non-employee roles and does not expose Owner accounts.
- Added Station Category management for listing, creating, editing names/base rates, and activating/deactivating categories.
- Added Station management for listing/filtering by station number/category/status, creating stations, editing station number/category/rate override, and displaying current operational status. Status changes are intentionally not offered because the existing status endpoint does not enforce reservation conflicts; the frontend therefore cannot use it to bypass reservation constraints.
- Added Owner reservation administration with status and Asia/Dhaka date filters, customer/guest names permitted by the Owner API response, recorded price snapshots, and a confirmed cancellation action. Guest contact is not displayed. Cancellation and any applicable refund continue to be handled by the existing backend.
- Added nested Owner-only routes, active navigation states, page titles, responsive management tables/forms, accessible labels and feedback, empty/loading/error states, and a reusable management shortcut section.
- No backend runtime code, Prisma schema, migrations, database records, authentication rules, or payment/reservation/session business logic were changed.

Backend endpoints reused:
- Employee management: `GET/POST /api/users/employees`, `PATCH /api/users/employees/:id`, `PATCH /api/users/employees/:id/status`.
- Categories: `GET /api/categories`, `POST /api/categories`, `PATCH /api/categories/:id`, `PATCH /api/categories/:id/status`.
- Stations: `GET /api/stations`, `POST /api/stations`, `PATCH /api/stations/:id`. Station operational status is display-only in the frontend.
- Reservations: `GET /api/reservations`, `POST /api/reservations/:id/cancel`.
- Owner dashboard: existing `GET /api/stations`, `/api/categories`, `/api/reservations`, `/api/payments`, `/api/sessions/active`, `/api/sessions/history`, and `/api/users/employees`.

Verification:
- Frontend `npm test` — passed, 6 tests (Asia/Dhaka calendar-date formatting, dashboard date ordering, and employee/category/station input validation).
- Frontend `npm run build` — passed with Vite (132 modules transformed).
- Backend `node --test test/auth.test.js` — passed. Added assertions for invalid/duplicate employee creation, elevated-role submission rejection, Employee and Customer denial, employee-only listing, and omission of password hashes. This test uses an in-memory Prisma test double.
- Backend `npm test` — could not start the full suite because `backend/.env.test` and `TEST_DATABASE_URL` are not configured for the required `playsphere_phase7_test` database. The test runner refused to proceed before connecting; no test database or development database was accessed.
- Browser smoke check confirmed that direct unauthenticated navigation to `/owner/employees` redirects to the login page. An authenticated management-page browser check could not be completed because the browser environment did not complete mocked API requests; no real backend authentication was claimed.
- `git diff --check` — passed. No Owner or Customer account was created and no database records were changed.

Limitations and Phase 8.4 scope:
- Owner/Employee revenue totals remain unavailable without a backend aggregate that accounts for payment status, allocations, and refunds; the dashboard shows recent payment activity only.
- Station status is read-only here because the existing endpoint lacks reservation-conflict checks. Add a status action only after the backend enforces the station, session, and reservation rules.
- `Plan.md` does not define a separate Phase 8.4 breakdown. Proposed remaining frontend scope is: Customer facility availability and reservation creation/cancellation; Employee gaming-session start, estimate updates, and completion; operational payment workflows/views using existing APIs; customer reservation/payment history refinements; and authenticated end-to-end role/security regression tests against a configured test backend. Customer session history remains out of scope until the backend exposes a Customer-authorized endpoint.

## Phase 8.4 — Employee Operations

Status: Complete.

Implemented:
- Added Employee station availability with category/rate/status display, search, filters, and read-only state controls. Station state transitions remain backend-managed to avoid bypassing reservations or active sessions.
- Extended the role-aware reservation page for Employee use: create direct confirmed reservations for a registered customer ID or as a guest, check availability before submitting, list/filter activity, cancel eligible reservations, and mark no-shows through existing staff endpoints. All date inputs and display use Asia/Dhaka.
- Added Employee gaming-session workflows to start guest, registered-customer, or confirmed-reservation sessions; update estimated end time; complete sessions; and view session detail/history. Billing, duration, and rate snapshots remain backend-calculated.

Backend endpoints reused:
- `GET /api/stations`, `GET /api/categories`.
- `GET /api/reservations`, `GET /api/reservations/availability`, `POST /api/reservations`, `POST /api/reservations/:id/cancel`, and `POST /api/reservations/:id/no-show`.
- `GET /api/sessions/active`, `GET /api/sessions/history`, `POST /api/sessions`, `GET /api/sessions/:id`, `PATCH /api/sessions/:id/estimated-end`, and `POST /api/sessions/:id/complete`.

## Phase 8.5 — Customer Reservations and Payment History

Status: Complete.

Implemented:
- Added a Customer facilities page based on active station categories and current station/rate data.
- Added reservation availability checks and a temporary reservation-hold flow. Customers submit only station/time details; the backend calculates the advance and expiry, rechecks availability, and confirms only after staff verifies payment.
- Added online payment-reference submission for holds using supported non-cash methods, hold-status refresh, customer-owned reservation history, and cancellation through the existing endpoint. The UI warns that a customer cancellation may forfeit a verified advance; the backend remains authoritative.
- Added a Customer payment-history page with customer-scoped record details, refund/action history, and the explicit late-payment consent flow for one of the Customer's confirmed reservations. Consent does not itself transfer money or confirm a reservation.
- Customer dashboard shortcuts now lead to real facilities, reservation, and payment pages. Customer session history remains omitted because no Customer-authorized session-history API exists.

Backend endpoints reused:
- `GET /api/stations`, `GET /api/categories`, `GET /api/reservations`, and `GET /api/reservations/availability`.
- `POST /api/payments/holds`, `GET /api/payments/holds/:holdId`, `POST /api/payments/hold/:holdId/payment`, `GET /api/payments`, `GET /api/payments/:id`, `POST /api/payments/:paymentId/consent-late-application`, and `POST /api/reservations/:id/cancel`.

## Phase 8.6 — Gaming Session and Staff Payment Workflows

Status: Complete.

Implemented:
- Added shared Owner/Employee gaming-session routes and navigation for active sessions, completed history, starting sessions, adjusting estimates, and completion. Session charges and rate snapshots are displayed only from backend results.
- Added staff payment operations: payment-proof verification/rejection, hold-payment verification, manual payments for backend-validated targets, outstanding-balance lookup, refunds with confirmation and a stable idempotency request key, late-payment application only after recorded customer consent, and explicit expired-hold processing.
- Added Customer payment detail and late-payment consent UI. Online proof remains a reference submission; no payment gateway or automatic charge is represented as implemented.
- Added loading, empty, error, success, and form-action states. Retry actions are available where collection loading can fail.

Backend endpoints reused:
- Sessions: `GET /api/sessions/active`, `GET /api/sessions/history`, `POST /api/sessions`, `GET /api/sessions/:id`, `PATCH /api/sessions/:id/estimated-end`, and `POST /api/sessions/:id/complete`.
- Payments: `GET /api/payments`, `GET /api/payments/:id`, `GET /api/payments/pending-verifications`, `GET /api/payments/refunds`, `GET /api/payments/session/:id/outstanding`, `GET /api/payments/reservation/:id/outstanding`, `POST /api/payments/manual`, `POST /api/payments/:id/verify`, `POST /api/payments/holds/:holdId/payments/:paymentId/verify`, `POST /api/payments/:paymentId/refund`, `POST /api/payments/:paymentId/apply-late`, `POST /api/payments/:paymentId/consent-late-application`, and `POST /api/payments/expire-holds`.

## Phase 8.7 — Owner Operational Reports and Responsive Integration

Status: Complete.

Implemented:
- Added Owner-only operational reports derived from existing payment, refund, session-history, and reservation collections, with 7/30/90-day and all-record filters.
- Report totals explicitly distinguish verified payment records from processed refunds. They are labeled as recorded activity, not recognized revenue; upcoming confirmed reservations are counted independently of the historical activity window.
- Replaced Employee/Customer dashboard anchor-only navigation with role-appropriate working routes and shortcuts. Added Owner session, payment, and report routes and navigation.
- Integrated responsive layouts for payment review/forms, reservation/facility tables, report summaries, and existing shell/sidebar. Added inline loading/error presentations for route content to avoid nested main landmarks.
- Added strict Dhaka-local date/time round-trip validation to reject normalized invalid calendar values.

Verification:
- `npm test` in `frontend/` — passed, 11 tests. Includes existing dashboard/management validation tests, Asia/Dhaka conversion and reservation-duration boundary tests, and report-total/date-window tests.
- `npm run build` in `frontend/` — passed with Vite (146 modules transformed).
- `git diff --check` — passed.
- Vite development server served the login page. Direct unauthenticated access to an Employee route redirected to login. Browser width checks at 390px, 768px, and 1280px showed no horizontal overflow on the login page.
- An authenticated UI smoke test used only a temporary local API response stub (not the backend). It exposed a conditional-hook ordering issue in the Employee station page; that issue was corrected. A full authenticated browser pass did not complete because the browser environment's API-origin/CORS setup did not allow the protected-page API requests. No real API integration is claimed.
- No backend source, Prisma schema, migration, database records, or payment/reservation/session business logic was changed for Phases 8.4–8.7. No accounts were created.

Limitations and remaining work:
- The backend has no payment-gateway integration; Customers submit a provider transaction reference, and staff perform verification.
- The backend has no Customer-authorized session-history endpoint, so Customer session history is unavailable.
- Employee workflows that require selecting a registered customer use the customer ID because no staff customer-search endpoint exists.
- At Phase 8.7 there was no backend reporting/aggregation endpoint. The new pre-Phase 9 sales endpoint and its calculation limitations are recorded below.
- Real authenticated end-to-end verification remains pending a configured API/test database and existing test accounts. The project documentation does not define Phase 8.8; any follow-up should prioritize those integration/security regression checks rather than inventing unsupported API behavior.

## Pre-Phase 9 — Sales, Category Photos, Theme, and PlaySphere Identity

Implemented:
- Added an Owner-only `GET /api/reports/sales?period=daily|weekly|monthly` endpoint and an SVG sales chart with period switching, BDT (`৳`) totals, axes, legends, tooltips, loading/error handling, and an empty state.
- Daily charts use 24 hourly buckets for the current Asia/Dhaka day; weekly charts use the latest seven Dhaka calendar days; monthly charts use each day of the current Dhaka calendar month.
- Gross collections sum verified `PaymentAllocation` amounts once, grouped by the payment's `verifiedAt` timestamp. Pending and rejected payments are excluded until verified. The chart subtracts only processed refunds belonging to verified payments, grouped by `processedAt`. Net collections are period gross less period refunds; a refund may relate to a collection from an earlier period. This is an operational collections report, not an authoritative accounting report.
- The reporting endpoint returns only aggregate dates and amounts, is authenticated, and is restricted to OWNER. It returns HTTP 503 with an explicit message if the existing Phase 7 payment migration is absent.
- Added nullable `StationCategory.imageName`; image files are stored outside PostgreSQL under `backend/uploads/category-images/`. Owners can add or replace JPEG, PNG, or WebP images through `PUT /api/categories/:id/image`; the 5 MB limit, MIME/signature checks, UUID filenames, and role authorization are enforced on the server. Images are served through an authenticated category route with `nosniff` and restrictive content policy headers.
- Category APIs include a versioned `imageUrl` or `null`. Customer facilities, Owner category management, and Employee station availability display consistent cropped photos or a placeholder. Existing categories remain usable without images.
- Added an additive migration at `backend/prisma/migrations/20261202120000_add_station_category_image_name/`. It has **not** been applied to any database. After confirming the intended target database, run `npx prisma migrate deploy` and `npx prisma generate` from `backend/`; do not reset the database.
- Added centralized light/dark theme context and CSS tokens, an accessible authenticated-header toggle, localStorage persistence under `PlaySphere-theme`, and an early HTML theme bootstrap to reduce flashes. Light remains the first-visit default.
- Replaced visible PlaySphere UI branding with **PlaySphere** and an inline controller SVG; updated sidebar, authentication, customer copy, error state, document metadata, and API connection messaging. No icon/chart dependency was added.
- Updated `Schema.md`, `Architecture.md`, and this progress record for the image field, reporting API, theme, branding, migration instructions, and deployment limitations. `design.md` documents the visual system.

Files created:
- Backend: `src/app/modules/reporting/salesReport.{service,route,controller,validations}.js`; `src/app/modules/stationCategory/stationCategory.images.js`; `prisma/migrations/20261202120000_add_station_category_image_name/migration.sql`; `test/sales-report.test.js`; `test/category-image.test.js`.
- Frontend: `src/components/SalesChart.jsx`, `CategoryImage.jsx`, `ThemeToggle.jsx`; `src/contexts/ThemeContext.jsx`; `src/services/reportsService.js`; `src/utils/salesChart.js`, `themePreferences.js`; `test/salesChart.test.js`, `theme.test.js`.

Files modified:
- Backend: `src/app.js`; station and station-category services/controllers/routes; `prisma/schema/station-category.prisma`; `.gitignore`.
- Frontend: test script; `index.html`; `src/main.jsx`; app shell; branding, theme, chart, and photo components/services; Owner reports and categories pages; Customer facilities and Employee station pages; dashboard/error/auth copy; `global.css`; BDT formatting.
- Documentation: `DEVELOPMENT_PROGRESS.md`, `Schema.md`, `Architecture.md`, and `design.md`.

Verification:
- Frontend `npm test` — passed, 15 tests, including chart empty/refund-only cases, BDT formatting, and theme initialization/persistence helper behavior.
- Frontend `npm run build` — passed; Vite transformed 153 modules.
- Backend focused tests `node --test test/category-image.test.js test/sales-report.test.js test/station-management.test.js` — passed, 8 tests. Covered Owner upload/replace, role-protected image viewing, invalid/mismatched image formats, oversize rejection, supported JPEG/PNG/WebP signatures, empty categories, daily/weekly/monthly boundaries, pending/unverified exclusion, refund calculation, empty totals, report authorization, and aggregate-only responses.
- `npx prisma validate` and `npx prisma generate` from `backend/` — passed with Prisma 7.10.1.
- No migration was applied and no database was reset or modified for this work.

Remaining limitations and manual verification:
- Category images use local persistent filesystem storage. A production deployment must mount durable storage at `backend/uploads/category-images/`; multiple application instances need shared durable storage. No external object-storage service was introduced.
- The additive category-image migration is pending. The development database also retains the previously documented Phase 7 migration status; verify and apply only approved migrations to the intended database before using these APIs.
- The chart is based on verified allocations and processed-refund event dates. It deliberately does not claim accounting recognition, profitability, or revenue by service date.
- With the intended database/migrations and API running, open Owner Reports and switch Daily/Weekly/Monthly; compare gross, refunds, and net against verified allocation/refund records and verify the zero-data state. As Employee and Customer, request `/api/reports/sales`; expect 403 (unauthenticated: 401).
- As Owner, upload a JPEG/PNG/WebP under 5 MB in Station Categories, replace it, and confirm the thumbnail changes. Try SVG or a file larger than 5 MB and confirm the API rejects it (415/413). Confirm a no-image category shows a placeholder in Owner categories, Customer Facilities, and Employee Station Availability; confirm authenticated Customer/Employee image reads work.
- In each role workspace, toggle dark mode, refresh, and confirm the choice persists; check login/registration, forms, tables, dialogs, status pills, and charts. At a narrow mobile viewport, verify the PlaySphere brand and controller icon fit without horizontal page overflow.
- Apply the additive migration only after checking `backend/.env`/`DATABASE_URL` and explicitly confirming the intended database. From `backend/`, run `npx prisma migrate deploy` followed by `npx prisma generate`; no automatic migration or reset is part of startup.

## Follow-up — Category Image Forms, Customer Payments, and Dark Theme

Problems identified from the current source:
- Category images could only be uploaded after a category already existed, from the table row. Create/Edit forms had no file picker, local preview, or remove action.
- Customer `/customer/payments` was routed and protected correctly, but computed `payments.filter(...)` during the initial render while `payments` was still `null`. This threw before the loading/error guards and caused the page to crash.
- The previous dark palette used blue-charcoal surfaces and missed the requested deep green-charcoal theme. Main surface/background, sidebar, chart, and form colors needed a centralized token update.
- Branding was already PlaySphere in the current React component, HTML title, navigation, and auth screens; a controller SVG was already present and no GameHub text remained in the source. It was retained rather than renamed again.

Fixes:
- Added the JPEG/PNG/WebP picker with client-side MIME and 5 MB validation, local preview and file-name display to Owner Create Category and Edit Category forms. Existing photos appear while editing; selecting a replacement previews it, and Owners can mark an existing image for removal or undo that choice. Submission first saves category fields, then uploads/removes its image using the existing `imageName`/filesystem storage. If the image operation fails after metadata save, the UI retains the saved category and displays an actionable upload error for retry.
- Added Owner-only `DELETE /api/categories/:id/image`, reusing the existing safe image store and nullable `StationCategory.imageName`. The API returns `imageUrl: null` after removal; repeated removal is safe. Customer and Employee image viewing remains authenticated and available. Existing create/list/edit category image exposure continues through `imageUrl` (no duplicate field or migration added).
- Fixed the payment page's null-state filtering and made payment history and reservation loading fail independently, with retryable error states and explicit empty states. Added a direct link to the already-existing Reservations advance/hold/reference-submission flow; verification, hold expiry, refunds, and late-payment consent continue using existing backend endpoints and rules. Payment statuses remain visible through the existing record/detail components.
- Added centralized dark tokens using the requested palette: main `#121714`, sidebar `#171F1B`, card/input `#202B25`, border `#354239`, primary text `#E8EEE9`, secondary text `#A5B2A9`, accent `#6FAF83`. The sidebar now has its own token; body, forms, charts, cards, and status colors consume shared theme variables. Existing localStorage persistence/bootstrap and toggle behavior are preserved.

Files changed:
- Frontend: `src/pages/owner/CategoriesPage.jsx`, new `src/components/CategoryImagePicker.jsx`, `src/utils/categoryImage.js`, `src/services/ownerManagementService.js`, `src/pages/customer/PaymentsPage.jsx`, new `src/utils/customerPayments.js`, `src/styles/global.css`, `test/categoryImage.test.js`, `test/customerPayments.test.js`, `test/theme.test.js`, `package.json`.
- Backend: station-category service/controller/routes and `test/category-image.test.js`; `backend/test/payment-service.test.js` now also checks customer payment-history ownership filters.
- Documentation: `DEVELOPMENT_PROGRESS.md`, `design.md`, `Architecture.md`, and the ordering of items in the `Schema.md` checklist.

Verification:
- Frontend `npm test` — passed, 22 tests. New coverage checks image MIME/size selection, create-then-upload and edit replacement/removal ordering, recovery details after upload failure, Customer payment initial-null/empty filters and payment/refund statuses, and the dark token palette/sidebar/input styling.
- Frontend `npm run build` — passed; Vite transformed 156 modules.
- Backend `node --test test/category-image.test.js test/payment-service.test.js test/sales-report.test.js test/station-management.test.js` — passed, 15 tests. Cases verify Owner-only photo removal, no remaining file, repeat removal, Customer history scoping to only the customer's reservations/sessions/holds, and rejection of another customer's outstanding-balance lookup.
- `npx prisma validate` — passed. No Prisma field or migration was added for this follow-up.
- Browser smoke tests against a temporary local mock API verified Owner category creation with an image preview, editing/replacing and removing an image; Customer Payments rendering for empty history and a 503 API error; the existing reservation advance link; a Customer facility image; and PlaySphere/controller branding on Login and Registration. Dark colors were inspected in the browser (`#121714` body, `#171F1B` sidebar, `#202B25` card), the preference survived refresh, and 390 px views had no horizontal overflow with the mobile theme toggle and opened sidebar brand visible.
- At the end of this follow-up, browser checks used a mock API and did not verify real backend payment data or database-backed uploads. The Phase 9 section below records the subsequent real-API browser checks and the current database status.

Remaining limitations/manual verification:
- The configured development database now reports up to date; the dedicated `playsphere_phase7_test` database still lacks migration `20261202120000_add_station_category_image_name`. Apply the existing migration to that confirmed test database only through an explicitly approved migration step.
- Real authenticated data loading for Customer Payments, cross-customer denial, and database-backed category upload/removal remain to be verified after the intended database migrations and a provisioned test account are available. Backend unit/API tests confirm role checks and ownership predicates.
- With the intended API running and migrations applied: sign in as Owner; create a category with an image, edit it and replace the image, then remove it; confirm placeholders and updated images in customer and employee station/category views. Sign in as Customer; open My payments, review empty/populated statuses and payment details, then use Reservations to create a hold and submit a transaction reference; verify late-payment consent remains available for an eligible own payment. Confirm another Customer cannot read that payment via direct API request.
- Check light/dark mode on login, all three role shells, category forms/previews, Customer Payments, tables, dialogs, and reports. At a 390 px viewport check the theme control and PlaySphere/controller branding fit and verify the preference survives a refresh.
- No migration was applied during this task. Development data was not modified; temporary integration-test fixture accounts were cleaned from the dedicated test database. No existing payment, reservation, pricing, or session rule was changed.

## Phase 9 — Final Integration and System Verification

Integration checks and findings:
- Confirmed the frontend Axios client is configured for the local Express API and the browser can make cross-origin requests to it. Against the real Express app and configured development database, `/api/health` returned 200; unauthenticated `/api/users/me`, `/api/categories`, and `/api/reports/sales?period=daily` returned 401.
- In the real browser, an invalid login reached the API and displayed its `Invalid email or password` response without a page exception. A deliberately expired token was rejected, removed from session storage, and redirected to `/login`. Registration renders, but no registration was submitted because that would write to the development database.
- No source integration regression was identified or changed in this phase. Successful login, role-specific application workflows, Customer payment data, and database-backed category image operations could not be exercised without provisioned test accounts.

Database and backend verification:
- `npx prisma migrate status` against the configured development database `Playsphereai` reported **Database schema is up to date!** No migration was applied.
- The dedicated database URL was verified to resolve to `playsphere_phase7_test` before running database tests. Its migration status shows only `20261202120000_add_station_category_image_name` pending. Reservation and gaming-session integration tests fail when fixture creation selects the missing `StationCategory.imageName` column; both tests clean up their temporary fixture accounts. A post-run check found zero recent integration-test fixture accounts remaining.
- Backend `npm test` cannot use its default configuration because `backend/.env.test` and `TEST_DATABASE_URL` are absent. After verifying the dedicated test database identity and supplying its URL only to the test process, 40 tests ran: 38 passed and 2 PostgreSQL integration tests failed for the missing category-image migration above. No test was weakened or skipped to obtain a pass.
- `npx prisma validate` and `npx prisma generate` — passed. Backend pure/unit and authorization tests passed in the full run; existing reservation and session integration workflows remain blocked by the test schema.

Frontend and browser verification:
- Frontend `npm test` — 22 passed. `npm run build` — passed (156 modules).
- Real browser used the actual local Vite frontend and Express backend, not a mock API. Login and Registration showed PlaySphere branding/controller icon. Login was checked at 390, 768, and 1280 px with no horizontal overflow; Registration was checked at the same widths, with no overflow at 390 px. Dark preference survived refresh and the computed page background was `rgb(18, 23, 20)`.
- No uncaught browser page exceptions occurred. The browser console showed expected HTTP 401 resource errors from intentional invalid-login and expired-token checks.
- Authenticated Owner, Employee, and Customer dashboards and their operational workflows were not verified in the browser because no test credentials are provisioned. The previous mock-API smoke checks are UI-only and are not treated as real integration verification.

Remaining Phase 9 blockers/manual steps:
- Apply the existing category-image migration to the confirmed dedicated test database through the approved manual migration process, then rerun the full guarded backend suite. The development database is already up to date; do not apply migrations there as part of this verification.
- Provide or provision appropriate non-production Owner, Employee, and Customer test accounts, then verify their successful login/logout, role navigation, reservation/session/payment/refund flows, image upload/view/removal, report charts, and profile workflows against the real backend.
- Category image files use local filesystem storage at `backend/uploads/category-images/`; deployments must provide durable persistent storage, and multiple backend instances must share it.
- **Phase 9 is not complete and PlaySphere is not ready for final demonstration** until the dedicated test database is aligned and successful authenticated real-backend role/workflow verification is completed.

## Station Category Descriptions

Implemented:
- Added nullable `StationCategory.description`, stored as `VARCHAR(500)`, while preserving the existing `imageName` column and image upload flow. Existing categories remain valid with a null description.
- Added exactly one additive migration: `20261202202400_add_station_category_description`. It adds only the nullable description column and was not applied.
- Category create, edit, list, and detail APIs now accept/return descriptions. Server validation trims descriptions, stores empty or whitespace-only values as null, and rejects non-text or values longer than 500 characters. Existing Owner-only write permissions are unchanged; authenticated Employee and Customer reads retain their existing authorization.
- Owner create/edit forms now include the labeled multiline Category Description field, a 500-character limit/counter, validation feedback, and prefilled existing content. Clearing a description submits null. Category image previews/uploads and rate/name fields remain integrated.
- Customer facility cards and dashboard category cards, Employee station/category views and staff category summaries, and the Owner category list display nonempty descriptions without reserving empty space when absent.

Files changed:
- Backend: `prisma/schema/station-category.prisma`; `prisma/migrations/20261202202400_add_station_category_description/migration.sql`; station-category validation/service; `test/station-management.test.js`.
- Frontend: new `src/components/CategoryDescription.jsx`, `CategoryDescriptionField.jsx`, and `src/utils/categoryDescription.js`; updated Owner categories, Customer facilities, Employee stations, dashboard record lists, management validation, owner category API service, shared styles, category image flow test, and package test script.
- Documentation: `Schema.md`, `DEVELOPMENT_PROGRESS.md`; PRD and Plan status notes now distinguish the previously verified database state from the new unapplied migration.

Verification:
- Backend `node --test test/station-management.test.js test/category-image.test.js test/payment-service.test.js test/sales-report.test.js` — 15 passed, 0 failed. Includes description create/optional null, response inclusion, add/update/clear, 500-character validation, and unchanged Owner-only writes/authorized reads; image and related regressions also passed.
- Frontend `npm test` — 25 passed, 0 failed. Added description normalization, empty clearing, maximum length, edit prefilling, empty display helper, and retained image/create/update flow coverage.
- Frontend `npm run build` — passed; Vite transformed 159 modules.
- `npx prisma validate` and `npx prisma generate` — passed.
- `npx prisma migrate status` — confirmed only `20261202202400_add_station_category_description` is pending on configured development database `Playsphereai`. No migration was applied and no category/station records were modified.

Manual step:
- After confirming the intended database, manually apply the existing migration from `backend/` with `npx prisma migrate deploy`, then run `npx prisma generate`. Do not reset the database or apply the migration automatically.

## Coordinated Booking, Customer Lookup, Operations, Billing, and Reporting Update — 2026-12-03

Implemented in the current worktree:
- Public and registered-customer booking pages support another booking without
  releasing an existing active hold. Guest references (up to ten) and the
  latest registered-customer hold are restored from browser session storage.
  Active, expired, and completed references remain inspectable; an old hold no
  longer permanently blocks a new booking.
- Hold creation uses stable idempotency keys across safe retries and guards
  repeated clicks. Guest retry metadata stores a keyed HMAC fingerprint rather
  than guest name/contact. The backend verifies that a reused key belongs to
  the same request and guest token. Existing ten-minute expiry, 30% advance,
  station locking, overlap protection, and hashed guest access tokens remain.
  Public responses do not expose guest contact details or payment history.
- Registered customers have an optional normalized contact number at
  registration/profile update. Staff-only lookup searches registered customers
  by case-insensitive email or normalized contact number, and groups guest
  reservations, holds, and sessions by guest name/contact. Empty and multiple
  matches are supported; public routes do not expose customer search.
- Staff reservation creation selects a registered customer from search results
  while guest creation remains available. Staff session creation can select an
  eligible confirmed reservation or a searched customer for walk-in sessions;
  guest walk-ins remain supported. The backend revalidates reservation status,
  station, expiry, and session constraints.
- Staff payment collection searches registered customers or guests, then
  selects a returned reservation/session/hold record instead of entering IDs.
  The UI shows station/category, scheduled time, total, paid, outstanding,
  payment status, and pending verification. Backend allocation and balances
  remain authoritative; partial payments, advances, verification, refunds,
  and the completed-session payment handoff remain supported.
- Owner-managed café opening/closing times are stored in `BusinessHours` and
  validated in `Asia/Dhaka`. Public browsing includes category descriptions,
  photos/fallbacks, BDT rates, station availability, and booking actions.
- Session completion uses the snapshotted hourly rate and 30-minute billing
  blocks, rounds the final charge down to BDT 5, and applies reservation
  advances, allocations, and processed refunds. Owner reporting attributes net
  revenue to saved category snapshots.

Schema and migration:
- Added nullable `User.contactNumber` and normalized guest-contact snapshot
  fields in additive migration
  `20261203162500_add_customer_contact_lookup`. Existing users are preserved;
  contact numbers are optional.
- The worktree also contains additive migrations
  `20261202120000_add_station_category_image_name`,
  `20261202202400_add_station_category_description`, and
  `20261203104100_business_hours_guest_booking_session_billing`.
- None of these four migrations was applied during this continuation. No
  database connection, reset, or migration command was made. The main
  `Playsphereai` database was not accessed. Integration tests require the
  separately configured `TEST_DATABASE_URL` and `TEST_DATABASE_HOST`, and the
  hard guard must confirm `playsphere_phase7_test` before any database test.

Verification:
- Backend non-database suite: 58 passed, 0 failed. PostgreSQL integration
  files were excluded; this does not verify database-backed/concurrency cases.
- Backend `npm test`: safely refused before connecting because
  `TEST_DATABASE_URL` is not configured for `playsphere_phase7_test`.
- Frontend `npm test`: 33 passed, 0 failed.
- Frontend `npm run build`: passed.
- Backend Prisma 7.10.1 `npx prisma validate` and `npx prisma generate`:
  passed. `git diff --check` and changed JavaScript syntax checks passed.
- Integration tests for guest hold concurrency/expiry, reservations, sessions,
  payments, and refunds remain unverified until the dedicated test database is
  configured and confirmed by the existing safety guard.

Remaining manual verification: configure and verify the exact dedicated test
database identity, apply pending migrations only to that database through the
approved process, and rerun the guarded integration suite. Then exercise
Owner, Employee, registered-customer, and guest reservation/session/payment
flows against the real application, including hold expiry/reuse, duplicate
submissions, and payment verification/refund behavior.

## Customer and guest search workflow correction

- Fixed staff search submission by removing the nested search form, preventing
  Enter-key submission of the containing workflow form, and using explicit
  non-submit search and result buttons. Search remains in the current page and
  presents loading, error, empty, and multiple-result states.
- Fixed Bangladesh phone matching by normalizing input and searching compatible
  canonical, national, and local digit forms against the existing string-valued
  `User.contactNumber`.
- Extended staff lookup results with eligible guest reservations and relevant
  active/completed sessions. Session selection now supports registered and
  guest searches, walk-ins, and eligible confirmed reservations; the backend
  rechecks reservation eligibility when starting a session.
- Reservation creation and payment collection use search results for selecting
  identities and payment records. Payment balances and allocations remain
  backend-calculated.
- This correction required no schema change and created no migration. The
  existing pending contact-lookup migration was not modified or applied.

Verification for this correction:
- Frontend `npm test`: 35 passed, 0 failed.
- Frontend `npm run build`: passed.
- Isolated backend customer lookup tests: 4 passed, 0 failed; backend changed
  JavaScript syntax checks passed.
- Backend `npm test`: stopped at the existing safety guard because
  `TEST_DATABASE_URL` is not configured for `playsphere_phase7_test`. No
  database connection or guard bypass was attempted.
- Browser verification with a local mocked API exercised registered/guest
  search, Enter and button submission, reservation/session/payment selection,
  and loading/error/empty/multiple-result states. It did not verify real
  backend/database integration.

Remaining workflow verification: configure the dedicated test database and
rerun the guarded backend suite. Then, as OWNER and EMPLOYEE, repeat customer
and guest lookups against the real API; create/select reservations; start
registered, guest-reservation, and walk-in sessions; and select/collect
payments. Confirm partial allocations, pending verification, and the automatic
session-completion payment handoff against backend-returned balances.

## Vercel, Neon, and Blob deployment preparation — 2026-12-13

Implemented without deploying, applying migrations, or connecting to any
database:

- The backend's existing default-exported `src/app.js` is the Vercel Express
  Function entry. `src/server.js` remains the local listener for `npm run dev`
  and `npm start`; it no longer starts a hold-cleanup interval. `/api/health`
  remains the stateless health endpoint. Production CORS requires exact HTTPS
  origin(s) supplied by `CORS_ORIGIN`, and server error logs include only
  non-secret error identity/code and request method/path.
- Hold overlap checks use `expiresAt > clock_timestamp()` in PostgreSQL, so
  time-expired holds stop blocking even if their status still says `ACTIVE`.
  Expired holds are marked and pending proofs are transitioned during
  on-demand cleanup before a new hold is created, or during existing hold
  read/payment/verification operations. Cleanup takes hold locks in a separate
  transaction before station booking locks; the 10-minute duration, allocation
  rules, and refund rules are unchanged. No interval or Cron is required.
- Added Vercel Blob client/server SDK support. Local uploads continue using the
  filesystem and the existing JPEG/PNG/WebP signature and 5 MB checks.
  Production Owners obtain path/type/size-restricted client upload
  authorization, send bytes directly from the browser to Blob, and then ask
  the backend to validate Blob metadata and actual image bytes before storing
  the public URL. The Blob read/write token is backend-only. Replacement and
  removal use row-locked category updates and safely remove the previous
  object. The migration utility provides a guarded dry-run and explicit apply
  mode for existing filesystem images; it refuses `Playsphereai` and
  `playsphere_phase7_test`.
- Prisma CLI configuration selects `DIRECT_URL` and falls back to
  `DATABASE_URL`; runtime adapter continues using pooled `DATABASE_URL`. The
  `pg` pool defaults to five connections with bounded idle/connect timeouts.
  Backend deployment build runs `prisma generate`, not migrations.
- Frontend uses `VITE_API_URL` (with `VITE_API_BASE_URL` as a compatibility
  alias), rejects missing/localhost/non-HTTPS production API configuration,
  and has a Vercel SPA fallback. Both Vercel project configurations keep the
  existing monorepo structure.

### Vercel project setup

- Frontend project root: `frontend`; Framework Preset: Vite; build command
  `npm run build`; output directory `dist`.
- Backend project root: `backend`; Framework Preset: Express; build command
  `npm run build` (Prisma Client generation); Express Function is the exported
  `src/app.js`.
- Frontend project environment: `VITE_API_URL=https://<backend-domain>`.
- Backend project environment: `NODE_ENV=production`,
  `DATABASE_URL=<Neon pooled URL>`, `DIRECT_URL=<Neon direct URL>`,
  `JWT_SECRET=<random secret of at least 32 characters>`,
  `JWT_EXPIRES_IN=1h`, `CORS_ORIGIN=https://<frontend-domain>`, and the
  connected Blob store's `BLOB_STORE_ID`, `VERCEL_OIDC_TOKEN`, and
  `BLOB_WEBHOOK_PUBLIC_KEY`. Add only intentional HTTPS frontend preview
  origins to `CORS_ORIGIN`. The database pool settings are optional and
  default to max 5 / idle 10000 ms / connect 5000 ms. `BLOB_READ_WRITE_TOKEN`
  is an optional compatibility fallback for local/external tools, not needed
  for Vercel OIDC and never belongs in the frontend project.

### Manual production database and image procedure

1. In a trusted local checkout, configure the production Neon pooled
   `DATABASE_URL` and direct `DIRECT_URL` only in the backend process
   environment. Independently confirm the hostname and database name before
   any command that connects.
2. From `backend/`, run `npm run prisma:migrate:deploy`, then
   `npm run prisma:generate`. These commands are deliberately not part of
   Vercel deployments. Do not run `migrate reset`; no migration was generated
   or applied for this deployment preparation.
3. If production categories refer to local image files, ensure the matching
   files are available under `backend/uploads/category-images/`. Set
   `CATEGORY_IMAGE_MIGRATION_DATABASE` and
   `CATEGORY_IMAGE_MIGRATION_HOST` to the exact intended database identity,
   configure a Blob store connection with OIDC or a compatibility
   `BLOB_READ_WRITE_TOKEN`, and run
   `npm run images:migrate-to-blob` for a read-only dry run. Verify every
   category/file mapping; only then run
   `npm run images:migrate-to-blob -- --apply`. The script updates only image
   URLs, does not alter schema, and refuses the protected development/test
   database names.
4. Configure the environment variables above in their respective Vercel
   projects, connect the same Git repository with the specified project root,
   and deploy only after the manual database/image preparation is approved.
   No deployment or production database operation was performed in this task.

### Verification

Deployment-focused checks:
- Backend database-independent tests — 58 passed, 0 failed. Both PostgreSQL
  integration test files were excluded.
- Backend `npm test` — safely refused before connecting because
  `TEST_DATABASE_URL` is not configured for `playsphere_phase7_test`; no
  database connection or migration was attempted.
- Frontend `npm test` — 35 passed, 0 failed.
- Frontend production `npm run build` — passed with
  `VITE_API_URL=https://playsphere-api.vercel.app`; the built application
  contains no localhost API URL.
- Backend `npx prisma validate` and `npm run build` (Prisma Client generation)
  — passed with Prisma 7.10.1.
- Backend JavaScript syntax checks — 89 files passed. Vercel configuration
  JSON validation and `git diff --check` — passed.
- `npm audit --omit=dev` reported transitive dependency advisories: 8 in the
  backend (7 high, 1 critical) and 4 high in the frontend. The suggested
  `--force` remediation includes breaking package changes, so no forced
  dependency upgrades were made; review and resolve these advisories before
  production release.

Blob uploads and database-backed hold expiry/concurrency remain unverified
without configured Blob credentials and the guarded test database.

## Neon demonstration Owner bootstrap and Blob OIDC follow-up — 2026-12-14

- Added the separate `npm run neon:bootstrap-owner` script; the existing
  local-only `db:bootstrap-owner` implementation is unchanged. The new script
  requires Owner name/email/password plus exact database-name and `.neon.tech`
  hostname confirmations. Inside one transaction it takes an advisory lock,
  verifies `current_database()`, `inet_server_addr()`, and
  `inet_server_port()`, refuses protected development/test databases, and
  refuses existing Owner or duplicate email records. It uses the existing
  bcrypt password utility and never prints credentials or a connection URL.
- Added isolated bootstrap tests for incorrect host, incorrect database,
  connected database/server mismatch, existing Owner, duplicate email, and
  successful bcrypt-hashed Owner creation under the transaction lock. The
  bootstrap refuses non-TLS Neon URLs and checks the live connection's TLS
  status.
- Replaced the Blob client-token flow with Vercel's official
  `handleUploadPresigned`/`uploadPresigned` flow. Signed upload URLs are
  restricted to the Owner-authorized category path, actual image MIME type,
  5 MB maximum, and a short expiry; the server does not send its signing
  credentials to the browser. The callback-signature public key is required.
- Blob server methods and the guarded migration utility accept Vercel OIDC
  (`BLOB_STORE_ID` plus Vercel-managed `VERCEL_OIDC_TOKEN`) and retain
  `BLOB_READ_WRITE_TOKEN` only as an SDK-supported compatibility fallback.
  Local filesystem uploads remain unchanged. Replacement, removal, image
  verification, and persisted public URLs continue using the existing flow.
- Manual setup: connect the backend Vercel project to the intended Blob store
  and enable its `BLOB_WEBHOOK_PUBLIC_KEY` connection variable. Vercel manages
  `VERCEL_OIDC_TOKEN`; do not copy it or any storage credential to the
  frontend. For the one-time Owner setup, use a trusted backend process
  environment with `DATABASE_URL`, `NEON_OWNER_BOOTSTRAP_DATABASE`,
  `NEON_OWNER_BOOTSTRAP_HOST`, `OWNER_NAME`, `OWNER_EMAIL`, and
  `OWNER_PASSWORD`; confirm the Neon host/database independently before
  `npm run neon:bootstrap-owner`, then remove those one-time variables.

Verification:
- Backend database-independent tests — 64 passed, 0 failed, including the
  five Neon bootstrap cases and production OIDC/presigned-upload authorization
  coverage.
- Backend `npm test` stopped at its existing guard because
  `TEST_DATABASE_URL` is not configured for `playsphere_phase7_test`; it did
  not connect to a database. No database or migration command was run.
- Frontend `npm test` — 35 passed, 0 failed.
- Prisma 7.10.1 `npx prisma validate` and `npm run build` (client generation)
  — passed.
- Backend syntax checks — 91 JavaScript files passed.
- Frontend production build — passed with `VITE_API_URL` set to an HTTPS API
  URL; inspected output contains presigned upload support and no localhost API
  URL.
- `git diff --check` and both Vercel JSON checks — passed.
- The production OIDC test used injected SDK calls and placeholder test
  credentials; no live Blob request or external database verification was
  performed.

## Production performance and diagnostics follow-up

- Root cause of completed-session `P2028`: each session in a page called
  `outstanding()`, opening its own interactive transaction and repeating schema,
  target, allocation, and refund reads. A page of 20 sessions could therefore
  start 20 transactions concurrently against the serverless pool (maximum 5),
  causing transaction/connection contention and expiry.
- Replaced the per-session path with one page-level transaction and a single
  payment query for all page sessions. The query loads all verified allocations
  for matched payments and processed refunds, then computes each session
  summary in memory. Refund shares still use whole cents, proportional
  allocation, and allocation-ID remainder order. Direct-session and
  reservation-linked allocations, guest/registered session records, payment
  statuses, outstanding amounts, and billing summaries remain present.
- Sales chart queries now aggregate verified allocation amounts and processed
  refunds by the existing Asia/Dhaka time buckets in PostgreSQL. Decimal sums
  are preserved and the existing report builder still produces the API shape.
  Added an Owner-only operations report endpoint using grouped payment/refund/
  session reads and counts, returning only the eight reservation rows displayed
  by the page. The Owner report no longer downloads four complete histories or
  re-aggregates them in the browser. Existing category revenue refund
  allocation logic remains unchanged and batched; no N+1 query was found.
- No migration or index was added. Existing payment `createdAt`, refund
  `(status, createdAt)`, allocation `paymentId`, and reservation station/customer
  indexes were reviewed. The completed-session/report date filters do not have
  an obvious dedicated composite index, but no representative `EXPLAIN` plan
  was available from the guarded test database and production was not queried;
  therefore no index was asserted necessary or generated.
- Server errors now have a server-generated or validated `X-Request-ID` exposed
  to browser clients. Prisma/database logs include safe code, model, sanitized
  `meta.error`, method, path, and correlation ID; credentials, URLs, email,
  phone-like values, amounts, and quoted values are redacted. Database errors
  return generic client messages.
- Category images now load lazily, decode asynchronously, and declare intrinsic
  dimensions while preserving existing CSS sizes and public Blob URLs.
  Employee pending-payment polling no longer restarts and performs an immediate
  duplicate request on every navigation path change.

Verification:
- Backend database-independent tests — 71 passed, 0 failed, including new
  completed-session balance/refund allocation, pagination, concurrent request,
  reporting aggregation, and diagnostic privacy coverage.
- Guarded backend `npm test` — refused to run because
  `TEST_DATABASE_URL` is not configured for `playsphere_phase7_test`; the guard
  stopped before connecting to any database. Integration tests remain to be run
  after configuring that explicitly guarded test database.
- Frontend tests — 35 passed, 0 failed. Production build — passed.
- Prisma 7.10.1 validation and Client generation — passed. Backend syntax checks
  — 93 JavaScript files passed.
- `git diff --check` — passed. No database was accessed, no migration was
  created/applied, and no deployment, staging, or commit was performed.

## Progressive Overview loading and responsive layouts - 2026-12-14

- The Overview requests were already independent, but the page waited for the
  slowest request before rendering any dashboard content. Dashboard sections
  now publish their own loading, error, empty, and ready states as each request
  completes; refresh clears volatile data first so old reservation, station,
  payment, and financial information is not presented as current.
- Added in-flight request sharing scoped by role and account to avoid duplicate
  calls during overlapping renders/remounts. Only the Owner employee reference
  list is cached (30 seconds); successful employee create/update/status changes
  invalidate it. Availability, payment balances, reservations, and financial
  reports are never cached.
- Owner Reports now renders sales and category charts independently while the
  operational summary loads or fails. Employee pending-payment badge refreshes
  share an in-flight call, without increasing its existing refresh interval.
- Dashboard list requests now ask for only the five recent payments and
  sessions shown in the staff Overview. The API accepts optional validated
  limits of 1-50; existing callers that omit a limit retain the prior full-list
  behavior.
- Responsive preview testing exposed a genuine narrow-screen revenue-chart
  overflow: the chart's 680px minimum width was expanding its parent instead
  of remaining inside its horizontal scroll region. Constrained the chart and
  plot containers while preserving the existing chart dimensions and allowing
  intentional chart scrolling. The public mobile category container also fits
  the 320px viewport, and category image aspect ratio remains 16:9.
- Mobile navigation remains a bounded drawer with a visible toggle, close
  backdrop, and Escape-key handling. Existing role-specific routes and links
  remain unchanged.
- The frontend has no custom modal/dialog components: sensitive confirmations
  use browser-native `window.confirm`, and dropdowns are native selects. These
  controls remain browser-managed rather than being clipped by app overlays.

Verification:
- Frontend tests: 43 passed. They cover concurrent section publication,
  duplicate in-flight reads, account isolation, employee-mutation cache
  invalidation, loading/error/empty panel states, mobile layout rules, and
  role-scoped navigation.
- Backend database-independent tests: 74 passed, including validation and
  service tests for bounded dashboard payment/session lists.
- Guarded backend `npm test` stopped before database access because
  `TEST_DATABASE_URL` is not configured for `playsphere_phase7_test`. No
  integration test database was available; no database was contacted or
  modified.
- Prisma 7.10.1 validation and Client generation passed. Backend syntax checks
  passed for 93 JavaScript files. The frontend production build passed with a
  non-production HTTPS API placeholder. `git diff --check` passed.
- In the local production preview, mocked API responses were used to check
  public category cards, guest booking form, login/register forms, Owner,
  Employee, and Customer dashboards, Owner reports/charts, and mobile drawer
  behavior at 320, 360, 375, 390, 414, 768, 1024, and 1440px. After the chart
  fix, no tested page exceeded its viewport width; the sales chart retains an
  inner scroll region on narrow screens. These mocked checks do not measure
  production network/API latency. No production endpoint or database was
  accessed.
- No migration, deployment, staging, or commit was performed.
