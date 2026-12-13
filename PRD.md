# PlaySphere — Product Requirements Document

**Product:** PlaySphere — Gaming Café Management System  
**Document version:** 1.0  
**Source baseline:** PlaySphere_PRD_v1.0.pdf, dated November 22, 2026  
**Project type:** Web-based full-stack application  
**Target market:** Gaming cafés in Bangladesh  
**Status:** Product scope and requirements baseline

> This Markdown document organizes the supplied PRD PDF. Where the source leaves a policy undecided, that uncertainty is retained unless a later approved project decision supersedes it. The approved Phase 7 payment rules below supersede any payment-related omissions in the source.

## 1. Product overview

### 1.1 Introduction
PlaySphere is a web-based Gaming Café Management System intended to centralize management of gaming stations, customer reservations, gaming sessions, payments, and related daily café operations. It addresses the coordination problems caused by manual records or disconnected tools.

The system supports three primary account roles—**Owner**, **Employee**, and **Customer**—and operational workflows for **guest customers**, who may receive café services without registering. Guest activities are entered through employee-operated workflows.

### 1.2 Vision
Provide gaming cafés with an accessible, organized digital management platform that simplifies daily operations, improves service management, and maintains reliable business records.

### 1.3 Problem
Gaming cafés operate different facility types (for example, standard PCs, premium PCs, and gaming consoles). They need to track availability, bookings, sessions, prices, and payments. Disconnected processes make it harder to prevent booking conflicts, calculate charges, and maintain transaction histories.

## 2. Goals and objectives

### 2.1 Primary goals
- Centralize café management activities.
- Organize gaming stations and their categories.
- Manage reservations and gaming sessions.
- Maintain accurate payment and transaction records.
- Provide separate permissions for owners, employees, and customers.
- Improve station-availability and pricing accuracy.
- Reduce manual record-keeping and operational confusion.

### 2.2 Project objectives
- Build a functional full-stack web application.
- Implement secure authentication and role-based authorization.
- Design a structured relational database.
- Implement RESTful APIs for frontend/backend communication.
- Apply validation and error handling.
- Provide an understandable, responsive UI.
- Demonstrate database-management and backend-engineering skills.

### 2.3 Success criteria
- Users can register and authenticate securely.
- Owners can manage employees and café information.
- Employees can manage stations and daily operations within assigned permissions.
- Customers can create and manage reservations.
- Sessions can be started, monitored, and completed.
- Charges are calculated using applicable pricing rules.
- Payments and transaction records are maintained.
- Unauthorized users cannot access restricted functionality.
- The application operates reliably during demonstration and pilot testing.

## 3. Target users and personas

| User | Needs | Primary objective |
|---|---|---|
| Owner | Employee management, station/category management, pricing controls, reservation oversight, payment records, reports | Maintain control over café operations and business activities |
| Employee | Station availability, reservation management, session controls, payment recording | Handle daily activities efficiently within assigned permissions |
| Registered Customer | Facility and price information, reservations, cancellation options, booking history | Reserve facilities and manage personal bookings |
| Guest Customer | Café service and session details entered by an employee | Use café facilities without an online account |

## 4. Roles and permissions

Role-based access control applies. Owner has the highest access; employees have operational permissions; customers access customer functionality. Guest activity is recorded by employees.

| Function | Owner | Employee | Customer |
|---|---|---|---|
| Manage employees | Yes | No | No |
| Manage station categories | Yes | As permitted | No |
| Manage stations | Yes | As permitted | No |
| Configure pricing | Yes | No | No |
| View reservations | All | Operational | Own |
| Create reservations | If needed | On behalf of customers | Own |
| Manage gaming sessions | Yes | Yes | No |
| Manage payments | Yes | Yes | No |
| View payment records | All | Operational | Own, where available |
| Manage own account | Yes | Yes | Yes |

The phrase “as permitted” means employee permissions must be configurable or otherwise explicitly assigned; the PRD does not define a detailed permission matrix beyond the table above.

## 5. Functional requirements

### 5.1 Authentication and user management

| ID | Requirement | Description |
|---|---|---|
| FR-01 | User Registration | Customers can create accounts with required registration information. |
| FR-02 | User Login | Registered users authenticate using email and password. |
| FR-03 | Password Security | Passwords are stored as secure hashes, never plain text. |
| FR-04 | Role-Based Access | Functionality is restricted according to the authenticated user's role. |
| FR-05 | Employee Management | Owner can create, manage, and deactivate employee accounts. |
| FR-06 | Account Status | Accounts support active and inactive states. |

Registered customers may optionally provide a contact number at registration
or add/update it in their profile. OWNER/EMPLOYEE users can search registered
customers by case-insensitive email or normalized contact number; this lookup
is staff-only and is not exposed as a public search endpoint.

### 5.2 Gaming station management

| ID | Requirement | Description |
|---|---|---|
| FR-07 | Station Categories | Owner can create/manage categories such as Standard PC, Premium PC, and PlayStation. |
| FR-08 | Category Pricing | Each category has a configurable base hourly rate. |
| FR-09 | Station Registration | Authorized users can add individual stations. |
| FR-10 | Station Identification | Every station has a unique station number, e.g. PC-01 or PS-01. |
| FR-11 | Station Availability | Station operational status is AVAILABLE, IN_USE, MAINTENANCE, or INACTIVE. |
| FR-12 | Station Category Relationship | Each station belongs to exactly one category; a category may contain multiple stations. |
| FR-13 | Station-Specific Pricing | Station-specific overrides are supported where applicable, in addition to category rates. |

### 5.3 Reservation management

| ID | Requirement | Description |
|---|---|---|
| FR-14 | Reservation Creation | Registered customers can submit reservations for available facilities. |
| FR-15 | Reservation Information | A reservation records customer, selected station/facility, scheduled date/time, and status. |
| FR-16 | Reservation Management | Employees can manage reservations according to permissions. |
| FR-17 | Reservation Cancellation | Customers can request or perform cancellations under the applicable policy. |
| FR-18 | Reservation Availability | Availability is checked before a reservation is confirmed. |
| FR-19 | Guest Reservations | Employees can record reservations or service requests for guests where applicable. |

### 5.4 Gaming session management

| ID | Requirement | Description |
|---|---|---|
| FR-20 | Session Creation | Authorized employees can start a session for a customer or guest. |
| FR-21 | Session Tracking | Record session start time and relevant station information. |
| FR-22 | Session Completion | Employees can end an active session. |
| FR-23 | Session Duration | Calculate duration for a completed session. |
| FR-24 | Session Charges | Calculate charges according to applicable pricing rules. |
| FR-25 | Session History | Maintain completed-session records. |

### 5.5 Payment management

| ID | Requirement | Description |
|---|---|---|
| FR-26 | Payment Recording | Authorized employees can record customer payments. |
| FR-27 | Payment Information | Record amount, payment method, date, and associated service/session. |
| FR-28 | Payment History | Maintain payment records for future reference. |
| FR-29 | Payment Status | Distinguish applicable states such as pending, paid, and refunded, where supported by the final workflow. |
| FR-30 | Transaction Review | Owner can review payment and transaction records. |

Phase 7 additionally requires:
- `CASH`, `BKASH`, `NAGAD`, `CARD`, and `BANK_TRANSFER` manual payment methods.
- A 10-minute online reservation hold and 30% advance based on the reservation's locked estimated cost.
- Staff verification of online transaction references; hold expiration is enforced independently of frontend timers.
- Multiple verified allocations, advance/final/walk-in payment records, refund records, and immutable audit history.
- Customer cancellation and no-show advance forfeiture; cafe-initiated cancellation refunds the advance.
- Payment statuses are calculated from verified allocations and processed refunds; individual verification state is separate.
- OWNER/EMPLOYEE can record and verify payments and approve refunds. Customers can see only their own records and submit proof for their own holds. Guest financial records are staff-only.
- Late payments remain preserved for manual refund or, only with customer consent, application to a new reservation. Payments are never silently transferred.

Staff reservation, session, and payment workflows use customer search and
selection rather than requiring staff to enter internal customer, reservation,
or session identifiers. Guest search uses the guest name/contact recorded on
reservations, holds, and sessions; it does not create guest accounts. Payment
context, balances, advances, and allocations are resolved and validated by
the backend.

### 5.6 Dashboard and reporting

| ID | Requirement | Description |
|---|---|---|
| FR-31 | Owner Dashboard | Owner can view a summary of café operations. |
| FR-32 | Operational Overview | Show total, available, and occupied stations, active sessions, and upcoming reservations. |
| FR-33 | Revenue Summary | Owner can review recorded revenue for selected periods. |
| FR-34 | Historical Records | Authorized users can review relevant historical operational records. |

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Normal operations should respond in a reasonable time; queries should be efficient; support multiple simultaneous users at expected pilot scale. |
| Security | Secure password hashes; authentication and authorization on protected API routes; input validation; secrets kept out of frontend code and public repositories. |
| Reliability | Invalid requests and database errors must be handled; important records must not be unintentionally lost; conflicting station assignments/reservations must be prevented. |
| Usability | Simple, understandable UI; role-aware navigation; useful form-validation messages; clear availability and reservation information. |
| Maintainability | Structured backend organization; separated frontend/backend responsibilities; Prisma ORM for database operations; Git/GitHub version control. |
| Compatibility | Modern web browsers; desktop and mobile screen sizes. |

## 7. Business rules

- **BR-01:** Every registered user has a unique email address.
- **BR-02:** Every station belongs to an existing station category.
- **BR-03:** Every station category has a valid base hourly rate.
- **BR-04:** A station under maintenance cannot be assigned to a new session.
- **BR-05:** A station marked IN_USE cannot be assigned to another simultaneous session.
- **BR-06:** A reservation must not conflict with another confirmed reservation for the same station and time period.
- **BR-07:** A session must have a valid start time before it can be completed.
- **BR-08:** Session charges follow applicable pricing rules.
- **BR-09:** Only authorized users perform restricted operational activities.
- **BR-10:** Historical records are preserved when users, stations, or categories are deactivated.
- **BR-11:** Financial amounts use appropriate decimal precision.
- **BR-12:** Station operational status remains consistent with active reservation and session records.

## 8. Core workflows

### 8.1 Customer registration and reservation
1. Customer creates an account.
2. Customer logs in and views facilities and applicable prices.
3. Customer selects a station/facility and reservation date/time.
4. System checks availability.
5. Customer submits the reservation.
6. System records the reservation and displays its status.

### 8.2 Employee-managed gaming session
1. Employee logs in and views station availability.
2. Employee selects an available station and identifies the customer or records a guest.
3. Employee starts the session; system records start time.
4. Employee ends the session when the customer finishes.
5. System calculates duration and applicable charges.
6. Employee records payment; system stores completed session and payment records.

### 8.3 Owner management
1. Owner logs in and opens the management dashboard.
2. Owner reviews station availability and reservations.
3. Owner manages employees and station categories.
4. Owner configures applicable pricing.
5. Owner reviews sessions, payment records, and operational summaries.

## 9. Database and data-management requirements

- **Primary database:** PostgreSQL.
- **ORM:** Prisma ORM.
- Major entities: Users, Station Categories, Stations, Reservations, Gaming Sessions, Payments, and relevant pricing/operational records.
- Each major entity has a unique primary identifier.
- Relationships use foreign keys.
- Unique constraints prevent duplicates where necessary.
- Required fields are validated.
- Financial values use decimal data types.
- Appropriate timestamps are maintained.
- Historical records are preserved where operationally necessary.
- Database records use CUID-based identifiers.

## 10. Technology stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React.js | User interface |
| Frontend | JavaScript, HTML5, CSS3 | Application logic, structure, styling |
| Backend | Node.js 24 LTS | JavaScript runtime |
| Backend | Express.js | Backend framework |
| Backend | Prisma ORM 7 | Database access and ORM management |
| Communication | REST API | Frontend/backend communication |
| Database | PostgreSQL 18 | Relational database |
| Database | Prisma Client | Queries and operations |
| Authentication | JWT | Authentication tokens |
| Security | bcrypt | Password hashing |
| Development | Visual Studio Code, npm | Editing and package management |
| Version control | Git, GitHub | Source control and hosting |
| Testing | Postman | REST API testing |
| Deployment | Affordable/free-tier hosting | Frontend, backend, and database hosting |

**JavaScript clarification:** The project is developed in JavaScript. Prisma 7 configuration and generated TypeScript-related files are handled by configured tooling; this does not mean the application is being converted to TypeScript.

## 11. MVP priorities

### Must Have
- Registration and login.
- Owner, Employee, and Customer roles.
- Secure password storage and role-based access.
- Station category and station management.
- Category-based pricing.
- Station availability.
- Customer reservations.
- Gaming session tracking.
- Session-charge calculation.
- Payment recording.
- Basic owner dashboard.

### Should Have
- Station-specific pricing overrides.
- Reservation and session history.
- Revenue summaries.
- Customer booking history.
- Improved operational reporting.
- Guest customer management.

### Could Have / Future
- Online payment gateway integration.
- Automated booking notifications.
- Advanced revenue analytics.
- Multiple café branches.
- Customer loyalty and membership.
- Promotions and discounts.

Future improvements must not delay the core MVP.

## 12. Out of scope
- Native Android or iOS apps.
- Full online payment gateway integration.
- Multi-branch enterprise management.
- Advanced accounting and payroll.
- Gaming software installation or remote PC control.
- Automated hardware monitoring.
- Real-time multiplayer game integration.

The last two items may be considered in future versions.

## 13. Risks, assumptions, and validation

### 13.1 Risks
- Reservation conflicts from simultaneous overlapping booking attempts.
- Incorrect pricing calculations causing inaccurate payment records.
- Incorrect permissions exposing restricted information.
- Session/station status inconsistencies disrupting operations.
- Semester and team-resource constraints.

### 13.2 Assumptions
- Target café has a manageable number of stations.
- Owner or authorized employees manage station information.
- Customers may use registered accounts or guest services.
- Café defines its own pricing and reservation policies.
- Initial application serves one café.
- Internet access is available.

### 13.3 Policy and implementation status

The source PRD predates later approved project decisions. Phase 5, Phase 6, and
Phase 7 decisions supersede its omissions:

- **Approved Phase 7 policies:** supported methods are CASH, BKASH, NAGAD, CARD,
  and BANK_TRANSFER; online reservation holds last ten minutes; the advance is
  30% of the reservation's locked estimate; staff manually verify online
  references; multiple payments, allocations, refunds, cancellation/no-show
  forfeiture, and café-initiated cancellation refunds follow the rules in §5.5.
- **Approved booking and operations policies:** café hours are configured in
  `Asia/Dhaka`; public category browsing, availability checks, and guest
  reservations do not require an account. Guest booking requires name/contact,
  a ten-minute hold, and the same 30% advance and manual verification as an
  account booking. Guest access is token-protected and public responses omit
  guest identity and payment history.
- **Approved reservation and billing policies:** confirmed intervals are
  exclusive per station and transactionally protected against overlap.
  `NO_SHOW` is allowed only after start time and before a session begins.
  Sessions bill in 30-minute blocks using the saved hourly rate, round partial
  blocks up, and floor the final charge to the nearest lower BDT 5. The larger
  actual/current versus estimated block count determines a projected bill;
  completed charges are preserved.
- **Implemented in source:** public category cards and guest/account booking,
  owner business-hours settings, station reservation indicators, secure
  reservation/payment workflows, completion-to-payment handoff, completed
  session history, payment-verification navigation indicator, customer
  payment error/empty states, and owner category-revenue reporting.
- **Database and verification status (2026-12-03):** additive migration
  `20261203104100_business_hours_guest_booking_session_billing` is present and
  unapplied. The existing category-image and category-description migrations
  remain intact and unapplied in this worktree. No database was connected to
  or modified for this task. The guarded database suite was not run because
  `TEST_DATABASE_URL` and `TEST_DATABASE_HOST` are not configured; do not infer
  integration-test success from unit tests. Prisma validation/client
  generation passed; 52 backend non-database tests and 29 frontend tests
  passed, and the frontend production build passed.
- **Future work:** notification delivery and actual payment-gateway integration
  are not part of Phase 7. No external gateway is integrated.

### 13.4 Customer discovery and staff workflow update

- Registered-customer contact numbers are nullable and normalized on write;
  existing customers are not required to provide one.
- Staff search supports case-insensitive email and Bangladesh contact numbers
  with or without the national leading zero or `+880` country code. Search
  works from Enter or the Search button without submitting an enclosing
  reservation/session form or navigating away.
- Staff can create reservations for a searched customer or a previously
  recorded guest, start sessions from eligible confirmed customer/guest
  reservations or registered/guest walk-ins, and collect payments after
  selecting a customer/guest and their reservation/session.
- Search results expose only staff-authorized identity data and show eligible
  reservations plus relevant active/completed sessions. The session/payment
  lookup supplies balances from the backend; staff do not enter record IDs or
  calculate amounts in the browser.
- Guest booking holds remain independent ten-minute holds. Multiple guest
  bookings can be created over time; an active hold remains recoverable after
  refresh and is not released when another booking is started. Repeated hold
  requests are idempotent, while the backend continues to enforce overlap,
  expiry, advance, allocation, and payment rules.
- Additive migration
  `20261203162500_add_customer_contact_lookup` is present and pending; it has
  not been applied to the main database. Database-backed integration
  verification remains blocked until the dedicated test database is safely
  configured and aligned with the pending schema migrations.

Other product decisions not covered by these approvals must be tracked
separately; the payment methods and advance-payment rules are not undecided.

## 14. Development and delivery phases
1. Requirements analysis and database design.
2. Backend setup and database modeling.
3. Authentication and user management.
4. Station and category management.
5. Reservation management.
6. Gaming session management.
7. Payment management.
8. React frontend development.
9. API integration and testing.
10. Security testing and bug fixing.
11. Deployment and documentation.

Phases may overlap, but core functionality must be completed and tested before optional enhancements.

## 15. Testing and acceptance criteria

### Functional
- Registration and login work.
- Each role receives appropriate access.
- Stations and categories can be managed.
- Reservations are checked for availability.
- Sessions can be started and completed.
- Charges are calculated correctly.
- Payments are recorded accurately.

### API
- Valid requests return expected responses.
- Invalid requests return appropriate errors.
- Protected routes reject unauthorized requests.
- Duplicate and conflicting operations are handled correctly.

### Database
- Foreign-key relationships work.
- Unique constraints are enforced.
- Required fields cannot be omitted.
- Historical records remain consistent.

### Security
- Passwords are not stored in plain text.
- JWT authentication is verified.
- Users cannot access restricted resources.
- Input validation is enforced.

The MVP is accepted when essential workflows work and major functional, security, and data-integrity requirements are satisfied.

## 16. Expected deliverables
- Functional PlaySphere web application.
- React.js frontend.
- Node.js/Express.js backend.
- PostgreSQL database.
- Prisma models and migrations.
- REST API.
- Authentication and authorization.
- Postman API testing collection.
- GitHub source repository.
- Deployed application.
- Project documentation and README.
- ER diagram and use-case diagram.
- Project proposal and final report.
- Demonstration and presentation materials.

## 17. Conclusion
PlaySphere organizes the major operations of a gaming café through one web application. The project demonstrates full-stack development, relational database management, backend engineering, authentication, authorization, and software testing. The scope prioritizes essential workflows and keeps future enhancements from delaying the MVP.
