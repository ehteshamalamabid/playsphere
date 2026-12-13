# PlaySphere — UX and Interface Design Specification

**Status:** Product-aligned design direction  
**Source:** PlaySphere PRD v1.0  
**Note:** The PRD specifies usability goals and workflows, but does not prescribe colors, typography, component library, exact screen layouts, or branding rules. Those visual choices remain design decisions.

## 1. Design goals

- Make everyday café operations understandable and efficient.
- Present station availability and reservation information clearly.
- Provide role-aware navigation and actions.
- Keep forms understandable with useful validation messages.
- Support desktop and mobile screen sizes and modern browsers.
- Keep guest-customer operations employee-led.
- Prioritize the Must Have MVP.

## 2. Information architecture

### Public / unauthenticated
- Login
- Customer registration
- Public facility/category and applicable pricing information, if enabled by the café

### Customer
- Customer home / facilities
- Station or facility availability
- Create reservation
- My reservations / booking history
- Reservation detail and cancellation action according to policy
- My account
- Own payment records, where available

### Employee
- Operations overview
- Station availability
- Reservations (operational view)
- Create reservation on behalf of a customer / guest service entry
- Start gaming session
- Active sessions
- Complete session and view calculated charge
- Record payment
- Operational payment/session history
- Own account

### Owner
- Owner dashboard
- Employees
- Station categories
- Stations
- Pricing configuration
- All reservations
- Gaming sessions
- Payment and transaction records
- Revenue summary / historical records
- Own account

Navigation must not be treated as authorization: API permissions remain authoritative.

## 3. Key screens and content

### 3.1 Authentication
**Login**
- Email
- Password
- Submit action
- Validation and authentication error feedback

**Customer registration**
- Required registration fields (exact field list to be confirmed)
- Unique email validation
- Password handling consistent with secure backend hashing

Employee accounts are created/managed by the owner; the PRD does not describe public employee self-registration.

### 3.2 Owner dashboard
Show the operational overview required by FR-31/FR-32:
- Total stations
- Available stations
- Occupied stations
- Active gaming sessions
- Upcoming reservations

Provide access to recorded revenue summaries for a selected period (FR-33). Dashboard figures should come from persisted system data and reflect a consistent reporting period.

### 3.3 Station and category management
**Category list/detail/form**
- Category name
- Base hourly rate
- Active/inactive management if category deactivation is supported
- Validation that base rate is valid

**Station list/detail/form**
- Unique station number (e.g. PC-01)
- Category
- Operational status: AVAILABLE, IN_USE, MAINTENANCE, INACTIVE
- Station-specific price override where enabled

Clearly distinguish operational status from booking status. Do not allow a maintenance or inactive station to be offered as available.

### 3.4 Customer reservation flow
1. Show facilities/stations and applicable pricing.
2. Let customer choose a station/facility and date/time.
3. Show availability result.
4. Allow submission only when eligible.
5. Display saved reservation and its status.
6. Provide cancellation request/action only according to the café's confirmed policy.

Availability must be rechecked on the server at submission time; a previously displayed available state can become stale.

### 3.5 Employee reservation workflow
- Operational reservation list.
- Create a reservation on behalf of a customer.
- Record a guest service/reservation where applicable.
- Show station, schedule, customer/guest reference, and status.
- Prevent overlap with another confirmed reservation.

### 3.6 Gaming session workflow
**Start**
- Select available station.
- Identify registered customer or enter guest details as allowed.
- Confirm start action.
- Display recorded start time and active state.

**Active session**
- Show station, customer/guest, and start time.
- Provide end-session action to authorized staff.

**Complete**
- Show end time, duration, applicable rate, calculated charge.
- Record completion and make it available in session history.

Billing presentation must follow the café's validated duration/rounding policy. Do not invent a rounding rule in the interface.

### 3.7 Payment workflow
- Support CASH, BKASH, NAGAD, CARD, and BANK_TRANSFER without a gateway integration.
- For online reservations, show the locked estimated cost, 30% advance, payment instructions, and ten-minute hold countdown; explain that only staff verification confirms the reservation.
- Let customers submit their transaction reference for their own active hold and view only their own payment history.
- Provide OWNER/EMPLOYEE workflows to verify/reject references, record completed-session payments, inspect pending/late payments, and approve/record refunds.
- Display the backend-calculated PENDING, PARTIALLY_PAID, PAID, REFUNDED, or PARTIALLY_REFUNDED status and preserve payment/refund history.
- Explain customer cancellation/no-show advance forfeiture and café-initiated cancellation refunds. Late payments require manual handling and explicit customer consent before application to another reservation.

### 3.8 History and reports
- Customer: own booking history and own payment records where available.
- Employee: operational records within permissions.
- Owner: all reservations and payment/transaction review, sessions, historical records, and selected-period revenue summary.

## 4. Reusable interface components

- Role-aware application shell and navigation.
- Form fields with labels, required indicators, inline validation, and error summary.
- Status indicators for station and reservation/session/payment states.
- Station availability list/grid.
- Reservation schedule/list.
- Session summary and charge breakdown.
- Payment entry and transaction table.
- Dashboard metric cards.
- Empty, loading, success, and error states.
- Responsive navigation for narrow screens.

These are proposed UI components to support PRD workflows.

## 5. Status presentation

### Station operational status
| Status | Meaning |
|---|---|
| AVAILABLE | Eligible for allocation, subject to reservation/time checks |
| IN_USE | Currently assigned to an active session |
| MAINTENANCE | Cannot be assigned to a new session |
| INACTIVE | Not operationally available |

### Reservation status
The PRD requires a reservation status but does not define its full state vocabulary. Final labels and transitions must be agreed with the café. At minimum, the UI should distinguish a confirmed booking from cancelled or otherwise non-confirmed bookings once those states are defined.

### Payment status
The PRD gives examples: pending, paid, refunded, where supported by the final workflow.

## 6. Responsive behavior

- Desktop: use available width for operational tables, station grids, and dashboard summaries.
- Tablet: allow grids to wrap and tables to scroll or transform into readable cards.
- Mobile: prioritize key status, customer, time, and action; use compact navigation and stacked forms.
- Do not hide validation messages or critical booking/session details at small widths.

## 7. Accessibility and usability guidance

The PRD requires an understandable interface and useful validation. Implementation guidance:
- Associate labels with form controls.
- Ensure keyboard-accessible actions and visible focus.
- Do not communicate state by color alone; include text labels.
- Use clear date/time formats and currency formatting appropriate to the café's configured currency.
- Confirm consequential actions such as ending a session or cancelling a reservation.
- Explain why a station/time is unavailable.
- Keep error messages actionable and avoid exposing internal errors.

## 8. Visual direction — decisions to make

The PRD does not specify a visual identity. Before implementation, choose and document:
- Brand colors and logo usage.
- Typography scale.
- Icon style.
- Component library or custom component approach.
- Currency display convention.
- Date/time display convention.
- Exact desktop/mobile breakpoints.

Do not interpret these design choices as requirements stated in the PRD.

## 9. UX acceptance checklist

- [ ] Navigation and available actions reflect user role.
- [ ] Customer can view facilities/pricing and manage own reservations.
- [ ] Employee can see availability and perform permitted operational workflows.
- [ ] Owner can manage staff, stations, categories, and pricing.
- [ ] Station status is clear and consistent.
- [ ] Availability is revalidated before reservation confirmation.
- [ ] Session start/end and charge details are understandable.
- [ ] Payment entry and history are clear.
- [ ] Forms show useful validation messages.
- [ ] Layout works on desktop and mobile.
- [ ] Restricted data/actions are not exposed through the UI or API.

## 10. Implemented appearance and identity

- The visible application identity is **PlaySphere**, with a compact inline SVG
  game-controller mark used in the sidebar and authentication screens.
- Shared design tokens provide light and dark palettes. Dark mode uses
  `#121714` main, `#171F1B` sidebar, and `#202B25` card/input surfaces;
  `#354239` borders; `#E8EEE9` primary text; `#A5B2A9` secondary text; and
  `#6FAF83` restrained green accents. Text, borders, form controls, status
  pills, and chart series use theme tokens. Dark primary actions use
  `#4B7858` with a `#3F684B` hover state for readable off-white button text.
- The authenticated header includes an accessible light/dark switch. The
  choice is stored as `PlaySphere-theme` in local storage and is restored by an
  early document script to reduce theme flash.
- Category photos use a consistent 16:9 crop with `object-fit: cover`; a
  neutral placeholder is used when no photo is available.
- Owner sales charts use responsive SVG rather than an additional chart
  dependency. Verified gross allocations, processed refunds, and net
  collections are visually distinct and use BDT (`৳`) labels. Daily/hourly,
  weekly/daily, and monthly/date labels follow the Asia/Dhaka calendar.

## 11. Theme and reporting accessibility

- Theme toggles and reporting-period controls have accessible names and state.
- Chart series have a visible legend, BDT-formatted axes, and point tooltips;
  activity totals remain available above the plot.
- Missing chart data produces a zero-total empty state rather than invented
  values. Status indicators retain text labels in both themes.

Category image upload and replacement controls use the same JPEG/PNG/WebP
selection and preview pattern in both Owner create and edit forms. The server
enforces the format and 5 MB limit; Owners can remove an existing image while
editing. Images retain a 16:9 crop.

## 12. Customer search and booking continuity

- Staff workflows provide a search field for registered customers by email or
  contact number and for guests by name/contact. Results show identifying
  information to distinguish multiple matches and clearly identify guests or
  inactive accounts.
- Reservation and session screens display the selected customer and eligible
  confirmed reservations, including station, category, and scheduled times.
- Payment collection displays each selected customer's reservation/session
  context, total, paid amount, outstanding balance, payment status, and
  pending-verification status before staff records a payment.
- Guest booking references remain private to the browser session. A clear
  “Book another reservation” action preserves the existing hold; an expired
  or completed hold does not block a new booking.
