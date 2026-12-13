import StatusPill from '../StatusPill.jsx';
import {
  formatDateTime,
  formatMoney,
  getRecentReservations,
  getUpcomingReservations,
} from '../../utils/dashboardFormatters.js';
import CategoryDescription from '../CategoryDescription.jsx';

function EmptyMessage({ title, message }) {
  return (
    <div className="empty-state empty-state--compact">
      <h3>{title}</h3>
      <p>{message}</p>
    </div>
  );
}

function ReservationRow({ reservation, showCustomer }) {
  const station = reservation.station?.stationNumber || 'Station unavailable';
  const customerName = showCustomer
    ? reservation.customer?.name || reservation.guestName || 'Guest'
    : null;

  return (
    <li className="record-list__item">
      <div className="record-list__main">
        <strong>{station}</strong>
        <span>
          <time dateTime={reservation.startAt}>{formatDateTime(reservation.startAt)}</time>
          {customerName && ` · ${customerName}`}
        </span>
      </div>
      <StatusPill status={reservation.status} />
    </li>
  );
}

export function ReservationList({ reservations, view = 'upcoming', showCustomer = false }) {
  const rows = view === 'upcoming'
    ? getUpcomingReservations(reservations).slice(0, 5)
    : getRecentReservations(reservations).slice(0, 5);

  if (rows.length === 0) {
    return (
      <EmptyMessage
        title={view === 'upcoming' ? 'No upcoming reservations' : 'No reservation history'}
        message={view === 'upcoming'
          ? 'Confirmed future reservations will appear here.'
          : 'Reservation activity will appear here when available.'}
      />
    );
  }

  return (
    <ul className="record-list">
      {rows.map((reservation) => (
        <ReservationRow
          key={reservation.id}
          reservation={reservation}
          showCustomer={showCustomer}
        />
      ))}
    </ul>
  );
}

export function SessionList({ sessions }) {
  if (sessions.length === 0) {
    return (
      <EmptyMessage
        title="No sessions to show"
        message="Session activity will appear here when recorded."
      />
    );
  }

  return (
    <ul className="record-list">
      {sessions.slice(0, 5).map((session) => (
        <li className="record-list__item" key={session.id}>
          <div className="record-list__main">
            <strong>{session.station?.stationNumber || 'Station unavailable'}</strong>
            <span>
              {session.customer?.name || session.guestName || 'Guest session'}
              {' · '}
              <time dateTime={session.startAt}>{formatDateTime(session.startAt)}</time>
            </span>
          </div>
          <StatusPill status={session.status} />
        </li>
      ))}
    </ul>
  );
}

export function PaymentList({ payments }) {
  if (payments.length === 0) {
    return (
      <EmptyMessage
        title="No payment activity"
        message="Payment records will appear here when available."
      />
    );
  }

  return (
    <ul className="record-list">
      {payments.slice(0, 5).map((payment) => (
        <li className="record-list__item" key={payment.id}>
          <div className="record-list__main">
            <strong>{formatMoney(payment.amount)}</strong>
            <span>
              {[payment.method, payment.kind, formatDateTime(payment.createdAt)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
          <StatusPill status={payment.verificationStatus || payment.status} />
        </li>
      ))}
    </ul>
  );
}

export function StationList({ stations }) {
  if (stations.length === 0) {
    return (
      <EmptyMessage
        title="No stations recorded"
        message="Station availability will appear here when stations are configured."
      />
    );
  }

  return (
    <ul className="record-list">
      {stations.slice(0, 6).map((station) => (
        <li className="record-list__item" key={station.id}>
          <div className="record-list__main">
            <strong>{station.stationNumber}</strong>
            <span>{station.category?.name || 'Category unavailable'}</span>
          </div>
          <div>
            <StatusPill status={station.operationalStatus || station.status} />
            {station.upcomingReservation && (
              <span className="table-secondary">
                {station.upcomingReservation.customerName} · {formatDateTime(station.upcomingReservation.startAt)}
                {' – '}{formatDateTime(station.upcomingReservation.endAt)}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CategoryList({ categories }) {
  if (categories.length === 0) {
    return (
      <EmptyMessage
        title="No categories recorded"
        message="Active station categories will appear here."
      />
    );
  }

  return (
    <ul className="record-list">
      {categories.slice(0, 6).map((category) => (
        <li className="record-list__item" key={category.id}>
          <div className="record-list__main">
            <strong>{category.name}</strong>
            <CategoryDescription description={category.description} />
            <span>{formatMoney(category.baseHourlyRate)} per hour</span>
          </div>
          <StatusPill status={category.isActive ? 'ACTIVE' : 'INACTIVE'} />
        </li>
      ))}
    </ul>
  );
}

export function FacilityList({ categories, stations }) {
  const activeCategories = categories.filter((category) => category.isActive);
  if (activeCategories.length === 0) {
    return (
      <EmptyMessage
        title="No active facilities"
        message="Active facility categories will appear here when available."
      />
    );
  }

  return (
    <div className="facility-list">
      {activeCategories.map((category) => {
        const categoryStations = stations.filter(
          (station) => station.categoryId === category.id && station.status !== 'INACTIVE',
        );
        const availableCount = categoryStations.filter(
          (station) => station.status === 'AVAILABLE',
        ).length;

        return (
          <article className="facility-card" key={category.id}>
            <div className="facility-card__header">
              <div>
                <h3>{category.name}</h3>
                <CategoryDescription description={category.description} />
                <p>{formatMoney(category.baseHourlyRate)} per hour</p>
              </div>
              <span className="facility-card__availability">
                {availableCount} available
              </span>
            </div>
            {categoryStations.length > 0 ? (
              <ul className="facility-card__stations">
                {categoryStations.slice(0, 6).map((station) => (
                  <li key={station.id}>
                    <span>{station.stationNumber}</span>
                    <StatusPill status={station.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-copy">No active stations in this category.</p>
            )}
          </article>
        );
      })}
    </div>
  );
}
