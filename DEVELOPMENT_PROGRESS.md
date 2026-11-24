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

### Unresolved decisions — do not assume
- Reservation status values and cancellation lifecycle.
- Minimum and maximum reservation duration.
- Guest identity fields and data-retention policy.
- Session billing rounding and minimum billable duration.
- Supported payment methods, partial payments, refunds, and advance payments.
- Whether payments may relate to reservations or require a separate invoice entity.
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
