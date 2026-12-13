import { Link } from 'react-router-dom';
import DashboardPanel from '../DashboardPanel.jsx';
import MetricCard from '../MetricCard.jsx';
import { CategoryList, PaymentList, ReservationList, SessionList, StationList } from './RecordLists.jsx';
import { getUpcomingReservations } from '../../utils/dashboardFormatters.js';

function getMetric(state, selectValue, detail) {
  if (!state || state.items === null) {
    return { value: '—', detail: state?.error ? 'Unavailable' : 'Loading' };
  }
  return { value: String(selectValue(state.items)), detail };
}

function countStations(stations, statuses) {
  return stations.filter((station) => statuses.includes(station.operationalStatus || station.status)).length;
}

export default function StaffDashboard({ role, data }) {
  const isOwner = role === 'OWNER';
  const upcoming = (items) => getUpcomingReservations(items).length;
  const metrics = isOwner
    ? [
        getMetric(data.employees, (items) => items.length, 'All employee accounts'),
        getMetric(
          data.employees,
          (items) => items.filter((employee) => employee.status === 'ACTIVE').length,
          'Active employee accounts',
        ),
        getMetric(data.stations, (items) => items.length, 'All tracked stations'),
        getMetric(data.stations, (items) => countStations(items, ['AVAILABLE']), 'Ready for use'),
        getMetric(data.stations, (items) => countStations(items, ['RESERVED']), 'Reserved within 30 minutes or in progress'),
        getMetric(data.stations, (items) => countStations(items, ['IN_USE']), 'Currently occupied'),
        getMetric(
          data.stations,
          (items) => countStations(items, ['MAINTENANCE', 'INACTIVE']),
          'Maintenance or inactive',
        ),
        getMetric(data.activeSessions, (items) => items.length, 'Currently active'),
        getMetric(data.reservations, upcoming, 'Confirmed and in the future'),
      ]
    : [
        getMetric(data.stations, (items) => countStations(items, ['AVAILABLE']), 'Ready for use'),
        getMetric(data.stations, (items) => countStations(items, ['RESERVED']), 'Reservation approaching or in progress'),
        getMetric(data.stations, (items) => countStations(items, ['IN_USE']), 'Currently occupied'),
        getMetric(data.activeSessions, (items) => items.length, 'Currently active'),
        getMetric(data.reservations, upcoming, 'Confirmed and in the future'),
      ];

  return (
    <>
      <div className={`metric-grid${isOwner ? ' metric-grid--owner' : ''}`}>
        {metrics.map((metric, index) => {
          const ownerLabels = [
            'Total employees',
            'Active employees',
            'Total stations',
            'Available',
            'Reserved',
            'In use',
            'Maintenance / inactive',
            'Active sessions',
            'Upcoming reservations',
          ];
          const employeeLabels = [
            'Available stations',
            'Reserved stations',
            'Stations in use',
            'Active sessions',
            'Upcoming reservations',
          ];
          return (
            <MetricCard
              key={isOwner ? ownerLabels[index] : employeeLabels[index]}
              label={isOwner ? ownerLabels[index] : employeeLabels[index]}
              value={metric.value}
              detail={metric.detail}
            />
          );
        })}
      </div>

      <section className="dashboard-shortcuts" aria-labelledby={`${role.toLowerCase()}-shortcuts-title`}>
        <div>
          <h2 id={`${role.toLowerCase()}-shortcuts-title`}>
            {isOwner ? 'Management shortcuts' : 'Operations shortcuts'}
          </h2>
          <p>Go directly to the areas you manage most often.</p>
        </div>
        <nav className="shortcut-links" aria-label={`${role.toLowerCase()} workspace shortcuts`}>
          {isOwner ? (
            <>
              <Link to="/owner/employees">Manage employees</Link>
              <Link to="/owner/categories">Manage categories</Link>
              <Link to="/owner/stations">Manage stations</Link>
              <Link to="/owner/reservations">Review reservations</Link>
              <Link to="/owner/sessions">Gaming sessions</Link>
              <Link to="/owner/payments">Payments</Link>
              <Link to="/owner/reports">Reports</Link>
            </>
          ) : (
            <>
              <Link to="/employee/stations">Station availability</Link>
              <Link to="/employee/reservations">Reservations</Link>
              <Link to="/employee/sessions">Gaming sessions</Link>
              <Link to="/employee/payments">Payments</Link>
            </>
          )}
        </nav>
      </section>

      <div className="dashboard-grid">
        <DashboardPanel
          id="stations"
          title="Stations"
          description="Current operational status"
          state={data.stations}
          emptyTitle="No stations recorded"
        >
          {(stations) => <StationList stations={stations} />}
        </DashboardPanel>

        {isOwner && (
          <DashboardPanel
            id="categories"
            title="Station categories"
            description="Active and inactive categories with current base rates"
            state={data.categories}
            emptyTitle="No categories recorded"
          >
            {(categories) => <CategoryList categories={categories} />}
          </DashboardPanel>
        )}

        <DashboardPanel
          id="reservations"
          title="Upcoming reservations"
          description="Confirmed bookings that have not started yet"
          state={data.reservations}
          emptyTitle="No reservations recorded"
        >
          {(reservations) => (
            <ReservationList reservations={reservations} showCustomer />
          )}
        </DashboardPanel>

        <DashboardPanel
          id="sessions"
          title="Active sessions"
          description="Sessions currently in progress"
          state={data.activeSessions}
          emptyTitle="No session activity"
        >
          {(sessions) => <SessionList sessions={sessions} />}
        </DashboardPanel>

        <DashboardPanel
          id="recent-sessions"
          title="Recently completed sessions"
          description="Latest completed operational activity"
          state={data.sessionHistory}
          emptyTitle="No completed sessions"
        >
          {(sessions) => <SessionList sessions={sessions} />}
        </DashboardPanel>

        <DashboardPanel
          id="payments"
          title="Recent payment activity"
          description="Latest payment records available to your role"
          state={data.payments}
          emptyTitle="No payment records"
        >
          {(payments) => <PaymentList payments={payments} />}
        </DashboardPanel>
      </div>
    </>
  );
}
