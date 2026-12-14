# PlaySphere — Development Plan

**Baseline:** PlaySphere PRD v1.0  
**Planning principle:** Deliver and test the Must Have MVP before optional enhancements.

## 1. Delivery objective

Deliver a functional single-café web application with:
- React.js frontend.
- Node.js 24 LTS / Express.js backend.
- Prisma ORM 7 and PostgreSQL 18.
- JWT authentication and bcrypt password hashing.
- Owner, Employee, and Customer roles.
- Station/category/pricing management.
- Reservations, sessions, charge calculation, payment recording.
- Basic owner dashboard.
- API, database, and security tests.
- Documentation and deployment.

## 2. Priorities

### Must Have — release gate
Registration/login; three account roles; secure password storage; role-based access; station/category management; category pricing; station availability; reservations; session tracking; charge calculation; payment recording; basic owner dashboard.

### Should Have — after core workflows
Station-specific price overrides; reservation/session history; revenue summaries; customer booking history; improved operational reporting; guest customer management.

### Could Have — future only
Online payment gateway; automated booking notifications; advanced revenue analytics; multi-branch support; loyalty/membership; promotions/discounts.

Do not let future features delay the MVP.

## 3. Phases and work packages

The phase sequence follows the PRD's 11-phase delivery plan. Phases may overlap where practical.

| Phase | Work | Key outputs / exit criteria |
|---|---|---|
| 1. Requirements & database design | Confirm unresolved policies; define entities, relationships, constraints, ER diagram | Approved schema design; policy questions logged |
| 2. Backend setup & data modeling | Initialize Node/Express project; configure Prisma 7/PostgreSQL; create schema and migrations | API starts; database connects; migrations apply |
| 3. Authentication & users | Registration, login, bcrypt, JWT, active/inactive accounts, owner employee management | Auth flows pass; protected routes enforce roles |
| 4. Stations & categories | Category CRUD and base hourly rate; station registration, unique number, status; authorized employee access | Categories/stations manageable; status and uniqueness rules tested |
| 5. Reservations | Customer bookings, employee-created guest/on-behalf workflows, availability and overlap checks, cancellation workflow | Conflicting confirmed bookings rejected; ownership enforced |
| 6. Gaming sessions | Start/end session; station assignment; duration and price calculation; history | No duplicate active station session; charges reproducible |
| 7. Payments | Manual methods CASH/BKASH/NAGAD/CARD/BANK_TRANSFER; ten-minute reservation holds; 30% locked-price advances; staff verification; payment allocations/status/history; refunds and audit | A hold confirms only after staff verifies payment; expiry releases the slot; outstanding balances/refund limits are enforced; cancellation/no-show forfeiture and café refunds are recorded; integration and concurrency tests run against the approved migration |
| 8. React frontend | Responsive role-aware screens and forms | Core journeys usable on desktop/mobile |
| 9. API integration & testing | Connect UI to REST API; Postman collection; functional and integration tests | End-to-end MVP workflows pass |
| 10. Security & bug fixing | Authorization review, input validation, error handling, conflict/race tests, regression fixes | Security and data-integrity acceptance criteria pass |
| 11. Deployment & documentation | Deploy frontend/API/database; README and project documentation; demonstration prep | Deployed application and handover documentation |

## 4. Suggested implementation order within phases

1. Establish repository structure and environment configuration.
2. Model core entities and constraints before building workflows.
3. Implement authentication and role enforcement.
4. Implement categories/stations before reservations and sessions.
5. Build reservation conflict prevention before exposing booking UI.
6. Build session lifecycle and charge calculation before payment recording.
7. Build dashboard from persisted operational data.
8. Integrate frontend incrementally with completed API modules.
9. Test all critical business rules and role boundaries.
10. Deploy only after migrations, environment variables, and smoke tests are verified.

This ordering elaborates the PRD phases; it does not change their priority.

## 5. Milestones

| Milestone | Completion definition |
|---|---|
| M1 — Design baseline | Requirements, unresolved decisions, ER model and architecture documented |
| M2 — Backend foundation | Express service and PostgreSQL/Prisma migration workflow run |
| M3 — Secure access | Registration/login and role-protected API work |
| M4 — Facility operations | Category and station management work |
| M5 — Booking workflow | Reservation creation and conflict prevention work |
| M6 — Session and billing | Session start/end, duration and charge calculation work |
| M7 — Payments | Employee payment recording and owner review work |
| M8 — MVP UI | Core owner, employee, and customer journeys integrated |
| M9 — Verified MVP | Functional, API, database, and security tests pass |
| M10 — Delivery | Deployed app, README, Postman collection, diagrams, presentation materials |

## 6. Testing plan

### Functional tests
- Registration and login.
- Role-specific access.
- Category and station management.
- Availability and reservation creation/cancellation.
- Session start and completion.
- Duration and charge calculation.
- Payment recording and review.
- Dashboard counts and revenue summaries.

### API tests
- Valid request returns expected response.
- Invalid request returns appropriate error.
- Missing/invalid JWT is rejected.
- Role-inappropriate request is rejected.
- Customer cannot access another customer's private records.
- Duplicate email/station number is rejected.
- Conflicting reservation/session operations are handled correctly.

### Database tests
- Foreign keys enforced.
- Unique constraints enforced.
- Required fields cannot be omitted.
- Decimal money precision retained.
- Historical records remain consistent after deactivation.
- Multi-record operations do not leave inconsistent station/session state.

### Security tests
- No plaintext passwords.
- JWT verification works.
- Restricted resources cannot be accessed by unauthorized users.
- Input validation is enforced.
- Secrets are not exposed in frontend code or public repository.

## 7. Acceptance checklist

- [ ] Customer registration and login work.
- [ ] Owner, Employee, and Customer permissions are enforced.
- [ ] Owner can manage employees.
- [ ] Categories have valid base hourly rates.
- [ ] Stations have unique station numbers and one category each.
- [ ] Station states are maintained correctly.
- [ ] Availability check prevents overlapping confirmed reservations.
- [ ] Employees can start and complete sessions for customers/guests.
- [ ] Duration and charges are calculated using confirmed café policy.
- [ ] Payments are recorded with required transaction details.
- [ ] Owner can review operational and revenue summaries.
- [ ] Historical records survive deactivation.
- [ ] Responsive UI works in modern desktop/mobile browsers.
- [ ] API, database, and security tests pass.
- [ ] Deployment and documentation deliverables are available.

## 8. Risks and mitigations

| Risk from PRD | Mitigation in plan |
|---|---|
| Reservation conflicts | Atomic booking workflow, conflict checks, concurrent-request tests |
| Pricing inaccuracies | Central pricing service, decimal money fields, policy sign-off, calculation tests |
| Unauthorized access | Server-side JWT and role checks, ownership checks, negative authorization tests |
| Database inconsistency | Transactions for related state changes, constraints, integrity tests |
| Semester/team constraints | MVP-first sequencing; defer Could Have features |

## 9. Policy, implementation, and verification status

### Approved business policies
- Phase 7 payment methods, ten-minute holds, 30% locked-price advances, staff
  verification, allocations, aggregate statuses, refunds, forfeiture, and
  customer-consented late-payment handling are approved; see the Phase 7 row
  above and PRD §5.5.
- Reservation cancellation/no-show rules, reservation timing, guest handling,
  session billing, and price snapshots have also been approved in their
  respective phases. Do not track these as unresolved policy questions.

### Implementation and verification
- Coordinated implementation now includes owner-configurable operating hours;
  public category discovery, availability, account and guest reservation
  holds; station overlap protection; derived RESERVED status; NO_SHOW
  transition enforcement; 30-minute session billing; completion-to-payment
  handoff; safe customer payment states; paginated completed sessions; payment
  verification notification; and Owner category net-revenue reporting.
- Added additive migration
  `20261203104100_business_hours_guest_booking_session_billing`. It remains
  unapplied, as do the existing category-image and category-description
  migrations in this worktree. No database was connected to or modified for
  this task.
- Verification on 2026-12-03: Prisma validation and client generation passed;
  52 backend unit/service tests passed; 29 frontend tests passed; and the
  production frontend build passed. Database-backed integration tests were
  not run because the required `TEST_DATABASE_URL` and `TEST_DATABASE_HOST`
  were unavailable. Do not represent the backend unit run as integration
  verification.
- Before applying any migration, independently verify the intended database
  name and host. The Prisma CLI uses `DIRECT_URL`, falling back to
  `DATABASE_URL` for local setups; test execution is guarded by the separate
  test-only URL and explicit host checks. Never use the development database
  for integration tests.

### Future work
- Notification delivery and actual payment-gateway integration are outside
  Phase 7; no external payment API is used.
- Remaining non-payment project decisions, such as Owner provisioning and
  employee permission granularity, should be tracked independently.

## 10. Deliverables

- Functional web application and React frontend.
- Node.js/Express backend.
- PostgreSQL database and Prisma models/migrations.
- REST API and authentication/authorization.
- Postman API collection.
- GitHub repository.
- Deployed application.
- README and project documentation.
- ER diagram and use-case diagram.
- Project proposal/final report.
- Demonstration and presentation materials.

## 11. Customer discovery and operations follow-up

Implemented workflows replace manual ID entry with staff-authorized customer
search and selection. Staff can create reservations for searched registered
customers or previously recorded guests, choose eligible confirmed customer
or guest reservations when starting a session, and select registered customers
or guests before viewing due reservations and sessions for payment collection.
Search works by Enter or button without refreshing/navigating, including when
embedded in another form. The backend remains authoritative for eligibility,
amounts, advance deductions, payment allocation, refunds, and duplicate
prevention; staff cannot start from expired, non-confirmed, or already-linked
reservations.

Registered-customer contact numbers are optional and use an additive,
nullable-field migration. Guest lookup reuses the saved guest name/contact
fields rather than creating accounts. Guest hold records remain private to
their high-entropy access tokens; request retries are idempotent, multiple
holds can be retained, and a valid hold is not released on refresh or when
starting another booking.

The migration `20261203162500_add_customer_contact_lookup` is pending and
unapplied to the main database. The test database environment is not
configured in this worktree, so database-backed integration checks must wait
for the exact `playsphere_phase7_test` database identity and required pending
migrations to be verified. Do not bypass the test safety guard.

## 12. Vercel deployment preparation

- Deploy `frontend/` and `backend/` as independent Vercel projects, with those
  directories as their respective root directories. Frontend: Vite, `npm run
  build`, output `dist/`; the SPA rewrite preserves direct React Router URLs.
  Backend: Vercel Express runtime using the default-exported
  `backend/src/app.js`; local `npm run dev` and `npm start` continue using
  `backend/src/server.js`.
- The backend build runs `prisma generate` only. Do not run migrations as part
  of either Vercel build. For a manually approved production rollout, verify
  the target Neon host/database, then run `npm run prisma:migrate:deploy` from
  `backend/` with `DIRECT_URL` set to the direct connection and
  `DATABASE_URL` set to the pooled runtime connection. Follow with
  `npm run prisma:generate`. Never use `migrate reset`.
- Configure a Neon pooled `DATABASE_URL` for runtime and a direct `DIRECT_URL`
  for Prisma CLI commands. Runtime pool defaults: five connections, a 10-second
  idle timeout, and a 5-second connection timeout.
- Production category images use Vercel Blob. Owners receive only scoped
  short-lived presigned upload URLs using Vercel OIDC; JPEG, PNG, WebP and the
  5 MB limit are validated server-side. Local development keeps filesystem
  storage. Existing image records can be prepared using the guarded migration
  utility's dry run and explicit `--apply`; use the connected store's OIDC
  environment or the legacy read-write token and verify database identity and
  local source files first.
- Hold validity is timestamp-based, with database-clock checks in booking
  conflicts and on-demand cleanup during hold creation and hold operations.
  No resident process interval or minute-based Cron is needed.
- Frontend Vercel variable: `VITE_API_URL`. Backend Vercel variables:
  `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`,
  plus the connected Blob store's `BLOB_STORE_ID`, `VERCEL_OIDC_TOKEN`, and
  `BLOB_WEBHOOK_PUBLIC_KEY`. `BLOB_READ_WRITE_TOKEN` is optional compatibility
  for local/external tools. Keep backend credentials server-side; only the API
  base URL belongs in the frontend.
- For the one-time Neon demonstration Owner account, run
  `npm run neon:bootstrap-owner` from `backend/` with
  `DATABASE_URL`, exact `NEON_OWNER_BOOTSTRAP_DATABASE` and
  `NEON_OWNER_BOOTSTRAP_HOST` confirmations, and `OWNER_NAME`, `OWNER_EMAIL`,
  and `OWNER_PASSWORD` supplied through a trusted process environment. The
  script only accepts confirmed `.neon.tech` hosts, verifies the live
  connection, and never promotes existing accounts. The existing
  `npm run db:bootstrap-owner` remains local-only.
