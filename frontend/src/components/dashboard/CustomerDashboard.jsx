import { Link } from 'react-router-dom';
import DashboardPanel from '../DashboardPanel.jsx';
import MetricCard from '../MetricCard.jsx';
import { FacilityList, PaymentList, ReservationList } from './RecordLists.jsx';
import { getUpcomingReservations } from '../../utils/dashboardFormatters.js';

function getMetric(state, selectValue, detail) {
  if (!state || state.items === null) {
    return { value: '—', detail: state?.error ? 'Unavailable' : 'Loading' };
  }
  return { value: String(selectValue(state.items)), detail };
}

function getFacilityState(categories, stations) {
  if (!categories || !stations) return null;
  if (categories.error || stations.error) {
    return { items: null, error: categories.error || stations.error };
  }
  return { items: categories.items, error: null };
}

export default function CustomerDashboard({ user, data }) {
  const facilityState = getFacilityState(data.categories, data.stations);
  const upcomingCount = (reservations) => getUpcomingReservations(reservations).length;
  const availableCount = (stations) => stations.filter(
    (station) => station.status === 'AVAILABLE',
  ).length;

  return (
    <>
      <section className="dashboard-shortcuts" aria-labelledby="customer-shortcuts-title">
        <div>
          <h2 id="customer-shortcuts-title">Your quick links</h2>
          <p>Explore stations, manage reservations, or review payment history.</p>
        </div>
        <nav className="shortcut-links" aria-label="Customer shortcuts">
          <Link to="/customer/facilities">Explore facilities</Link>
          <Link to="/customer/reservations">Manage reservations</Link>
          <Link to="/customer/payments">Payment history</Link>
        </nav>
      </section>
      <div className="metric-grid">
        <MetricCard
          label="Upcoming reservations"
          {...getMetric(data.reservations, upcomingCount, 'Confirmed and in the future')}
        />
        <MetricCard
          label="Available stations"
          {...getMetric(data.stations, availableCount, 'Across active facilities')}
        />
        <MetricCard
          label="Payment records"
          {...getMetric(data.payments, (payments) => payments.length, 'Your account activity')}
        />
      </div>

      <div className="dashboard-grid dashboard-grid--customer">
        <DashboardPanel
          id="facilities"
          title="Facilities and stations"
          description="Current station states and category rates"
          state={facilityState}
          emptyTitle="No facilities available"
        >
          {(categories) => (
            <FacilityList categories={categories} stations={data.stations.items} />
          )}
        </DashboardPanel>

        <DashboardPanel
          id="reservations"
          title="Your reservations"
          description="Upcoming bookings and recent history"
          state={data.reservations}
          emptyTitle="No reservation history"
        >
          {(reservations) => (
            <div className="reservation-groups">
              <section>
                <h3>Upcoming</h3>
                <ReservationList reservations={reservations} view="upcoming" />
              </section>
              <section>
                <h3>Recent history</h3>
                <ReservationList reservations={reservations} view="recent" />
              </section>
            </div>
          )}
        </DashboardPanel>

        <DashboardPanel
          id="payments"
          title="Your payment history"
          description="Payment records associated with your account"
          state={data.payments}
          emptyTitle="No payment records"
        >
          {(payments) => <PaymentList payments={payments} />}
        </DashboardPanel>
      </div>
      <p className="dashboard-note">
        Reservation and payment data is returned by the backend for your account. Session history is not
        shown because the backend has no Customer-authorized session-history endpoint.
      </p>
    </>
  );
}
