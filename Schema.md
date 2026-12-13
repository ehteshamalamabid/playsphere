# PlaySphere — Database Schema Design

**Database:** PostgreSQL 18  
**ORM:** Prisma ORM 7 / Prisma Client  
**Identifier strategy:** CUID-based identifiers  
**Status:** Proposed logical schema derived from the PRD; confirm open policy choices before production migration.

## 1. Design principles

- Model the PRD's major entities: Users, Station Categories, Stations, Reservations, Gaming Sessions, Payments, and relevant operational/pricing data.
- Use unique primary identifiers and foreign keys.
- Enforce unique email and station number.
- Require valid category base hourly rates.
- Use decimal types for money.
- Maintain timestamps.
- Preserve historical records when accounts/stations/categories are deactivated.
- Prevent overlapping confirmed reservations and simultaneous active sessions.
- Keep the project in JavaScript; Prisma-generated/configuration TypeScript-related files do not imply a TypeScript application.

## 2. Entity relationship overview

```text
User 1 -------- * Reservation * -------- 1 Station
  |                                         |
  |                                         * -------- 1 StationCategory
  |
  | 1 -------- * GamingSession * -------- 1 Station
                       |
                       | 1 -------- * Payment

Reservation / GamingSession may refer to a registered User
or carry guest-customer details captured by employee workflows.
```

The guest relationship is intentionally shown as an unresolved modeling choice. The PRD requires guest workflows but does not prescribe a dedicated guest entity or exact identification fields.

## 3. Proposed entities and fields

### 3.1 User
| Field | Suggested type | Constraints / purpose |
|---|---|---|
| id | String (CUID) | Primary key |
| name | String | Required display name; confirm registration fields |
| email | String | Required, unique; registered-user identity |
| contactNumber | String? (VARCHAR(15)) | Optional normalized contact number for staff lookup; existing accounts may remain null |
| passwordHash | String | Required for account login; bcrypt hash only |
| role | Enum: OWNER, EMPLOYEE, CUSTOMER | Primary account roles |
| status | Enum: ACTIVE, INACTIVE | Account status |
| createdAt | DateTime | Creation timestamp |
| updatedAt | DateTime | Update timestamp |
| deactivatedAt | DateTime? | Optional lifecycle timestamp |

**Notes:** The PRD requires unique email, active/inactive accounts, and owner-managed employee accounts. It does not specify profile fields, owner bootstrap process, password reset, or whether a café has exactly one owner account.

### 3.2 StationCategory
| Field | Suggested type | Constraints / purpose |
|---|---|---|
| id | String (CUID) | Primary key |
| name | String | Required category name |
| description | String? (VARCHAR(500)) | Optional explanatory text; trimmed by the API, empty values become null |
| baseHourlyRate | Decimal(12,2) | Required valid base hourly rate |
| imageName | String? | Optional generated category image filename; image bytes are stored on disk |
| isActive | Boolean | Supports deactivation without history loss |
| createdAt / updatedAt | DateTime | Timestamps |

Unique category-name constraint is a suggested safeguard; the PRD does not explicitly require category names to be unique.

### 3.3 Station
| Field | Suggested type | Constraints / purpose |
|---|---|---|
| id | String (CUID) | Primary key |
| stationNumber | String | Required, unique identifier such as PC-01 |
| categoryId | String | Required FK to StationCategory |
| status | Enum: AVAILABLE, IN_USE, MAINTENANCE, INACTIVE | PRD-defined operational states |
| hourlyRateOverride | Decimal(12,2)? | Optional station-specific pricing override |
| createdAt / updatedAt | DateTime | Timestamps |
| deactivatedAt | DateTime? | Optional lifecycle timestamp |

Each station belongs to exactly one category. A category may have many stations.

### 3.4 Reservation
| Field | Suggested type | Constraints / purpose |
|---|---|---|
| id | String (CUID) | Primary key |
| customerId | String? | FK to User for registered customer; nullable for guest workflow if chosen |
| stationId | String | FK to Station |
| startAt | DateTime | Required scheduled start |
| endAt | DateTime | Required scheduled end; supports overlap check |
| status | ReservationStatus | Exact values/transitions require policy decision |
| guestName | String? | Candidate guest field; validate requirements |
| guestContact | String? | Candidate guest field; validate requirements |
| createdById | String? | Employee/owner who entered booking, FK to User |
| createdAt / updatedAt | DateTime | Timestamps |
| cancelledAt | DateTime? | Optional cancellation timestamp |

**Important:** A reservation needs a time interval to detect overlap. The PRD says scheduled date/time but does not specify duration representation or minimum/maximum duration. Confirm that a start/end interval is the intended policy.

Suggested overlap predicate for half-open intervals: existing.startAt < requested.endAt AND existing.endAt > requested.startAt, limited to the same station and the confirmed status set. Use a transaction/concurrency-safe strategy; a preflight UI check alone is not enough.

### 3.5 GamingSession
| Field | Suggested type | Constraints / purpose |
|---|---|---|
| id | String (CUID) | Primary key |
| stationId | String | Required FK to Station |
| customerId | String? | FK to User for registered customer |
| reservationId | String? | Optional FK if session originated from a reservation |
| startedById | String | Employee/owner user who starts session |
| endedById | String? | Employee/owner user who ends session |
| guestName | String? | Candidate guest details; confirm policy |
| guestContact | String? | Candidate guest details; confirm policy |
| startAt | DateTime | Required valid start time |
| endAt | DateTime? | Null while active |
| durationSeconds | Int? | Calculated on completion |
| appliedHourlyRate | Decimal(12,2)? | Recommended snapshot of rate used |
| totalCharge | Decimal(12,2)? | Calculated final charge |
| status | SessionStatus | Suggested ACTIVE, COMPLETED; confirm if more states needed |
| createdAt / updatedAt | DateTime | Timestamps |

A database/service invariant must ensure no more than one active session per station. A maintenance or inactive station cannot start a new session. Persisting the applied rate and final charge is recommended for historical reproducibility.

### 3.6 Payment
| Field | Suggested type | Constraints / purpose |
|---|---|---|
| id | String (CUID) | Primary key |
| reservationId / sessionId / holdId | String? | Payment is associated with a reservation, gaming session, or temporary hold; database check requires a valid target |
| recordedById / verifiedById | String / String? | Preserves recorder and verifier identities |
| amount | Decimal(12,2) | Positive BDT amount |
| method | String | Approved methods: `CASH`, `BKASH`, `NAGAD`, `CARD`, or `BANK_TRANSFER`; online hold proof excludes CASH |
| kind | PaymentKind | Advance, final, walk-in, or adjustment |
| status / verificationStatus | Enum | Individual payment lifecycle and staff-verification state are distinct |
| paidAt / verifiedAt | DateTime? | Payment and verification timestamps |
| reference | String? | Provider transaction reference |

`PaymentAllocation` records one positive allocation to exactly one reservation or session. `PaymentRefund` records a positive, separately approved/processed amount and refund method/reference. Payment and refund records are retained; reference uniqueness is scoped to method. The approved Phase 7 policy defines multiple payments, advances, refunds, and allocations.

## 4. Suggested enums

```text
UserRole:
  OWNER
  EMPLOYEE
  CUSTOMER

AccountStatus:
  ACTIVE
  INACTIVE

StationStatus:
  AVAILABLE
  IN_USE
  MAINTENANCE
  INACTIVE

SessionStatus (proposed):
  ACTIVE
  COMPLETED

PaymentStatus (approved aggregate values):
  PENDING
  PARTIALLY_PAID
  PAID
  PARTIALLY_REFUNDED
  REFUNDED

PaymentVerificationStatus:
  PENDING
  VERIFIED
  REJECTED
  LATE_MANUAL_HANDLING

ReservationStatus:
  To be finalized with café policy.
```

Only StationStatus and the primary user roles/account active-inactive concept are explicit in the PRD. Session and reservation enum values above are proposals; PaymentStatus values are examples explicitly mentioned by the PRD.

## 5. Constraints and indexes

### Required uniqueness
- `User.email` unique (BR-01).
- `Station.stationNumber` unique (FR-10).

### Required relationships
- `Station.categoryId` references an existing category (BR-02).
- Reservation references its station and, where registered, customer.
- Session references its station and, where registered, customer.
- Payment references the associated service/session and recording user.

### Suggested indexes
- User `(contactNumber)` for staff customer lookup.
- Reservation `(stationId, startAt, endAt, status)` for availability/conflict queries.
- Reservation `(customerId, startAt)` for customer booking history.
- GamingSession `(stationId, status)` for active-session lookup.
- GamingSession `(customerId, startAt)` for history.
- Payment `(createdAt)` and association foreign keys for transaction review.
- Station `(categoryId, status)` for operational lists.

Indexes are implementation recommendations, not explicit PRD constraints.

## 6. Data integrity rules

| Rule | Enforcement approach |
|---|---|
| Unique registered email | Database unique constraint + validation |
| Station belongs to category | Non-null FK |
| Category base rate valid | Required decimal + positive-value validation/check |
| Maintenance station cannot start session | Service validation and transactional update |
| IN_USE station cannot start another session | Transaction + active-session uniqueness/invariant |
| No overlapping confirmed reservation | Transaction/concurrency-safe conflict prevention |
| Session must start before completion | Required start timestamp; completion validation |
| Charge follows pricing policy | Centralized calculation service; store final charge |
| Restricted operations protected | API authentication and authorization |
| Deactivation preserves history | Soft deactivation/status, not destructive cascade |
| Money uses decimal precision | PostgreSQL numeric / Prisma Decimal |
| Station state consistent | Transactionally coordinate station and session changes |

## 7. Prisma schema sketch

The following is a conceptual Prisma-style starting point, not a complete drop-in schema. Confirm enum values, guest handling, and Prisma 7 project configuration before migration.

```prisma
enum UserRole {
  OWNER
  EMPLOYEE
  CUSTOMER
}

enum AccountStatus {
  ACTIVE
  INACTIVE
}

enum StationStatus {
  AVAILABLE
  IN_USE
  MAINTENANCE
  INACTIVE
}

enum SessionStatus {
  ACTIVE
  COMPLETED
}

enum PaymentStatus {
  PENDING
  PAID
  REFUNDED
}

model User {
  id           String        @id @default(cuid())
  name         String
  email        String        @unique
  passwordHash String
  role         UserRole
  status       AccountStatus @default(ACTIVE)
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt

  reservations Reservation[]
  sessions     GamingSession[]
}

model StationCategory {
  id             String    @id @default(cuid())
  name           String
  description    String?   @db.VarChar(500)
  baseHourlyRate Decimal   @db.Decimal(12, 2)
  imageName      String?   @db.VarChar(255)
  isActive       Boolean   @default(true)
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  stations       Station[]
}

model Station {
  id                 String        @id @default(cuid())
  stationNumber     String        @unique
  categoryId        String
  status            StationStatus @default(AVAILABLE)
  hourlyRateOverride Decimal?     @db.Decimal(12, 2)
  createdAt         DateTime      @default(now())
  updatedAt         DateTime      @updatedAt

  category          StationCategory @relation(fields: [categoryId], references: [id])
  reservations      Reservation[]
  sessions          GamingSession[]

  @@index([categoryId, status])
}

model Reservation {
  id          String   @id @default(cuid())
  customerId  String?
  stationId   String
  startAt     DateTime
  endAt       DateTime
  status      String   // Replace with finalized ReservationStatus enum
  guestName   String?
  guestContact String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  customer    User?    @relation(fields: [customerId], references: [id])
  station     Station  @relation(fields: [stationId], references: [id])

  @@index([stationId, startAt, endAt, status])
  @@index([customerId, startAt])
}

model GamingSession {
  id                String        @id @default(cuid())
  stationId         String
  customerId        String?
  guestName         String?
  guestContact      String?
  startAt           DateTime
  endAt             DateTime?
  durationSeconds   Int?
  appliedHourlyRate Decimal?      @db.Decimal(12, 2)
  totalCharge       Decimal?      @db.Decimal(12, 2)
  status            SessionStatus @default(ACTIVE)
  createdAt         DateTime      @default(now())
  updatedAt         DateTime      @updatedAt

  station           Station       @relation(fields: [stationId], references: [id])
  customer          User?         @relation(fields: [customerId], references: [id])
  payments          Payment[]

  @@index([stationId, status])
  @@index([customerId, startAt])
}

model Payment {
  id           String        @id @default(cuid())
  sessionId    String?
  amount       Decimal       @db.Decimal(12, 2)
  method       String        // Approved methods: CASH, BKASH, NAGAD, CARD, BANK_TRANSFER
  status       PaymentStatus @default(PENDING)
  paidAt       DateTime?
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt

  session      GamingSession? @relation(fields: [sessionId], references: [id])

  @@index([sessionId])
  @@index([createdAt])
}
```

### Sketch limitations and approved Phase 7 decisions
- Add creator/employee relations and deletion behavior deliberately; the abbreviated sketch omits some audit relations.
- Reservation statuses remain `CONFIRMED`, `CANCELLED`, `COMPLETED`, and `NO_SHOW`; temporary payment holds are a separate lifecycle.
- Guest identity is stored on employee-operated reservation/session workflows; the Phase 7 hold retains the same guest details.
- Payments relate to a reservation, session, or temporary hold; allocations target exactly one reservation or session. Multiple and partial payments are approved.
- Cross-row allocation and refund totals are guarded by transactional application logic and row locks; PostgreSQL row-level checks and foreign keys do not enforce those aggregate sums.
- Review Prisma 7 configuration and generated-client setup against the actual repository/tooling.

## 8. Historical data and deletion policy

BR-10 requires history preservation when users, stations, or categories are deactivated. Prefer inactive flags/status and timestamps. Avoid cascading deletes from users/stations/categories into reservation, session, or payment history. Define restricted deletion behavior for referenced records.

## 9. Phase 7 payment schema

The approved Phase 7 model separates hold, payment, allocation, refund, and audit concerns:

- `ReservationHold` is separate from `Reservation.status`; it has its own `ACTIVE`, `CONFIRMED`, `EXPIRED`, and `CANCELLED` lifecycle and a server-enforced `expiresAt`.
- `Payment` has one billable reservation/session target and may retain its originating hold, payment kind, manual or online verification status, transaction reference, verifier, and audit relations.
- `PaymentAllocation` distributes a verified payment across a reservation or session without duplicating the original payment amount.
- `PaymentRefund` preserves partial/full refund history and its approving employee/owner.
- Refund request keys provide idempotency for retry-safe refund processing.
- `PaymentAction` provides immutable payment/hold/refund audit events.
- Supported methods are `CASH`, `BKASH`, `NAGAD`, `CARD`, and `BANK_TRANSFER`.
- Aggregate statuses are `PENDING`, `PARTIALLY_PAID`, `PAID`, `REFUNDED`, and `PARTIALLY_REFUNDED`; they are calculated by backend services.
- Aggregate statuses are derived from verified allocations and processed refunds rather than stored redundantly on Reservation or GamingSession.
- Reservation advances use 30% of the locked `estimatedCost`.
- Linked reservation/session payments use restricted foreign keys to preserve financial history.
- Method/reference uniqueness prevents duplicate online references within the same payment method scope.

## 10. Remaining schema and rollout items

The Phase 7 payment policies and target relationships are approved and described
in §9. They are not open decisions. The additive image, description,
business-hours/guest-booking/session-billing, and customer-contact migrations
remain in the worktree; deployment preparation does not apply them or modify a
database. `backend/prisma.config.ts` uses `DIRECT_URL` for Prisma commands and
falls back to `DATABASE_URL` for existing local environments. Runtime Prisma
Client uses the pooled `DATABASE_URL`; backend database tests separately
require `TEST_DATABASE_URL` and `TEST_DATABASE_HOST`. Do not apply migrations
without independently confirming the exact target database.

Remaining project decisions outside the approved payment policy:
1. Optional user profile fields beyond the currently implemented account fields.
2. Owner bootstrap/provisioning process.
3. Employee permission granularity.

Notification delivery and payment-gateway integration are future work, not
requirements for the Phase 7 schema.

## 10. Schema acceptance checklist

- [ ] CUID identifiers on major records.
- [ ] Unique email and station number.
- [ ] Every station has exactly one category.
- [ ] Category base rate is required and valid.
- [ ] Financial values use decimal precision.
- [ ] Reservation conflict prevention is concurrency-safe.
- [ ] A station cannot have multiple active sessions.
- [ ] Maintenance/inactive stations cannot start sessions.
- [ ] Session start precedes completion.
- [ ] Station/session state changes are atomic and consistent.
- [ ] Deactivation preserves historical records.
- [ ] Foreign keys and required fields are tested.

## 11. Station category image storage

The category image field remains nullable so existing categories work without
a photo. `StationCategory.imageName` retains its existing `VARCHAR(255)`
column and supports both legacy generated filenames and Vercel Blob HTTPS
URLs; no additional migration is needed for Blob. Local development continues
to store validated JPEG, PNG, and WebP files under
`backend/uploads/category-images/`. Production uses Vercel Blob public images
and never treats the Function filesystem as durable storage.

Owner image uploads are authorized by the existing JWT/role middleware.
Production uses Vercel Blob's client-upload protocol: a backend route grants a
short-lived token restricted to the category path, allowed media types, and
5 MB size; the browser never receives `BLOB_READ_WRITE_TOKEN`. The backend
checks Blob metadata and image signatures before saving the public Blob URL.
Replacing or removing an image clears/updates the database row under a
category row lock, then removes the replaced Blob. Existing local files remain
supported for development and can be copied with the guarded
`backend/src/scripts/migrate-category-images-to-blob.js` utility.

The nullable image column was introduced by
`20261202120000_add_station_category_image_name`. No migration is run by a
Vercel build. For production, first verify the intended Neon host/database,
then from `backend/` run `npm run prisma:migrate:deploy` with `DIRECT_URL`
pointing to the direct connection (the Prisma config falls back to
`DATABASE_URL` for local setups), followed by `npm run prisma:generate`.
For existing images, configure the migration utility's explicit database name
and host guards, review the dry-run, then run
`npm run images:migrate-to-blob -- --apply`. The utility refuses the protected
`Playsphereai` development database and the `playsphere_phase7_test` database.

## 12. Station category descriptions

`StationCategory.description` is nullable `VARCHAR(500)`. Existing categories
remain valid with a null description. The category API trims descriptions and
stores empty or whitespace-only values as null; create, update, list, and detail
responses include the field. The additive migration is
`20261202202400_add_station_category_description`.

The migration remains unapplied. Confirm `DIRECT_URL` and pooled
`DATABASE_URL` target the intended database before manually running
`npm run prisma:migrate:deploy` from `backend/`, followed by
`npm run prisma:generate`. Local environments may omit `DIRECT_URL` and use
`DATABASE_URL` for Prisma CLI commands. Do not reset or seed the database.

## 13. Operating hours, public guest booking, and billing snapshots

The additive migration
`20261203104100_business_hours_guest_booking_session_billing` introduces:

- `BusinessHours`, a single-café record with `opensAt` and `closesAt` stored as
  `HH:mm`, an update timestamp, and a database check for valid same-day hours.
  Reservation validation interprets these times in `Asia/Dhaka`; a missing
  configuration blocks new bookings.
- Nullable `categoryNameSnapshot` fields on reservations, holds, and sessions
  so reporting can preserve category attribution after station reassignment.
- Nullable `requestKey` and hashed `guestAccessTokenHash` on reservation holds,
  unique where present, for safe guest access and duplicate-request protection.
  Guest holds can have a null `createdById` and do not require a customer FK.
- Nullable payment `requestKey` for idempotent collection, and nullable
  `recordedById` / payment-action actor for guest-submitted records.
- Nullable session block-count and pre-rounding charge snapshots. New
  completions record actual, estimated, selected 30-minute blocks, and
  pre-rounding amount; null snapshot fields preserve prior completed-session
  charges rather than recalculating them.

Reservation/hold/payment operations retain existing foreign-key and audit
relationships. The migrations described in §§11–14 remain unapplied; the current task did not
run `migrate deploy`, reset a database, or modify database records.

## 14. Registered customer contact lookup

The additive migration
`20261203162500_add_customer_contact_lookup` adds nullable
`User.contactNumber VARCHAR(15)` and an index without requiring or modifying
existing user records. Registration and profile updates normalize supported
phone-number formats before storage; Bangladesh mobile numbers are stored in
canonical `880` form regardless of whether staff enters the national leading
zero, local digits, or `+880`. Staff lookup checks canonical and compatible
legacy digit forms, and email matching is case-insensitive. The migration also adds
nullable normalized guest-contact columns to Reservation, ReservationHold,
and GamingSession and backfills those columns from existing guest contact
values without replacing the original display values. It remains unapplied
to the main database. Search returns only staff-authorized guest reservation,
hold, and active/completed session identities; no schema change is required
for search or selection.
