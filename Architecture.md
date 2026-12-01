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
- Guest customers are represented in employee-operated service workflows, not as a fourth required login role.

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
| Categories & stations | Category CRUD, base hourly rate, station registration, status, station override | Owner; employees as permitted |
| Reservations | Customer bookings, employee-managed bookings, availability/conflict checks, cancellation workflow | Customer, Employee, Owner |
| Gaming sessions | Start/end session, duration and charge calculation, session history | Employee, Owner |
| Payments | Record payments, payment status/history, transaction review | Employee, Owner; customer own records where available |
| Dashboard & reports | Station counts, active sessions, upcoming reservations, revenue period summary | Owner; historical records to authorized users |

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
1. Authenticate customer or authorized employee.
2. Validate requested station, start/end date-time, and customer/guest details.
3. Confirm station exists, is eligible, and is not inactive or under maintenance.
4. Check for overlapping confirmed reservations for the same station.
5. Check current active session/operational constraints as applicable.
6. Create reservation using a database transaction and appropriate concurrency protection.
7. Return the resulting reservation status.

**Integrity requirement:** BR-06 prohibits overlapping confirmed reservations for the same station and period. A simple UI availability check is insufficient because two requests can race. Enforce conflict prevention in the service/database transaction strategy.

Reservation status values and cancellation policy are not enumerated in the PRD; define them only after policy validation.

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
5. Calculate charge using the café's confirmed billing/rounding policy.
6. Store final duration/charge and completion state.
7. Reconcile station status with remaining active reservations and maintenance state.
8. Make the completed session available in history.

The PRD does not specify rounding, minimum billable duration, or whether price is snapshotted at session start. These decisions must be validated. Persisting the applied rate and final charge is recommended to preserve historical accuracy.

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
| `/api/categories` | List categories; owner category management |
| `/api/stations` | List availability; authorized station management |
| `/api/reservations` | Customer booking, own bookings, operational management |
| `/api/sessions` | Start, complete, list/history |
| `/api/payments` | Record and review payment records |
| `/api/dashboard` | Owner operational and revenue summaries |

Use HTTP status codes consistently, validate request bodies/parameters, and return actionable but non-sensitive error messages. Exact response envelopes, pagination, filtering, and versioning remain implementation choices.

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

The PRD calls for affordable/free-tier hosting for frontend, backend, and database. It does not name a hosting provider or prescribe topology. Deployment should therefore keep these deployable units separate:
- React frontend static build.
- Node/Express API service.
- PostgreSQL database service.

Use environment-specific configuration and secure database credentials. Hosting provider, domain, CI/CD, backup schedule, monitoring, and production scaling must be selected during implementation.

## 11. Architecture decisions still open

| Decision | Why it is open |
|---|---|
| JWT storage and refresh strategy | Not specified by PRD; security-sensitive |
| Employee permission granularity | PRD says “as permitted” without a permission catalogue |
| Reservation status lifecycle | Status is required but exact values are not listed |
| Booking duration limits | Explicitly listed for validation |
| Billing rounding/minimum duration | Explicitly listed for validation |
| Guest identity fields and retention | Explicitly listed for validation |
| API payloads, pagination, versioning | Not prescribed |
| Hosting, backups, monitoring | Provider and operational policy not prescribed |

## 12. Traceability
This architecture supports PRD sections 4–10 and 13–16, especially FR-01–FR-34, BR-01–BR-12, the three core workflows, the stated stack, and the functional/API/database/security acceptance criteria.
