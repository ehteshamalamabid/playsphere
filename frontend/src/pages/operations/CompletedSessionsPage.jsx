import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/Button.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import FormField from '../../components/FormField.jsx';
import LoadingState from '../../components/LoadingState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { getCompletedSessions, getSession } from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';

const pageSize = 20;

function sessionName(session) {
  return session.customer?.name || session.guestName || 'Guest session';
}

function formatDuration(minutes) {
  const duration = Number(minutes);
  if (!Number.isFinite(duration) || duration < 0) return 'Unavailable';
  const wholeMinutes = Math.round(duration);
  const hours = Math.floor(wholeMinutes / 60);
  const remainder = wholeMinutes % 60;
  return hours > 0 ? `${hours}h ${remainder}m` : `${remainder}m`;
}

export default function CompletedSessionsPage({ role = 'EMPLOYEE' }) {
  const [sessions, setSessions] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [filters, setFilters] = useState({ search: '', fromDate: '', toDate: '' });
  const [appliedFilters, setAppliedFilters] = useState({});
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [selectedSession, setSelectedSession] = useState(null);
  const [detailsError, setDetailsError] = useState('');

  useEffect(() => {
    let active = true;
    setSessions(null);
    setLoadError('');
    getCompletedSessions({ ...appliedFilters, page, pageSize })
      .then((result) => {
        if (!active) return;
        setSessions(result.sessions);
        setPagination(result.pagination);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });
    return () => { active = false; };
  }, [appliedFilters, page, reloadKey]);

  async function showDetails(session) {
    setSelectedSession(null);
    setDetailsError('');
    try {
      setSelectedSession(await getSession(session.id));
    } catch (error) {
      setDetailsError(getApiErrorMessage(error));
    }
  }

  function applyFilters(event) {
    event.preventDefault();
    setAppliedFilters({
      ...(filters.search.trim() ? { search: filters.search.trim() } : {}),
      ...(filters.fromDate ? { fromDate: filters.fromDate } : {}),
      ...(filters.toDate ? { toDate: filters.toDate } : {}),
    });
    setPage(1);
  }

  if (sessions === null && loadError) {
    return (
      <ErrorState
        inline
        title="Completed sessions are unavailable"
        message={loadError}
        actionLabel="Try again"
        onAction={() => setReloadKey((key) => key + 1)}
      />
    );
  }
  if (sessions === null) return <LoadingState inline label="Loading completed sessions" />;

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow={role === 'OWNER' ? 'Owner operations' : 'Café operations'}
        title="Completed sessions"
        description="Search completed gaming sessions, review their final billing, and open the outstanding payment workflow."
        actions={(
          <Button
            type="button"
            className="button--secondary button--small"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Refresh
          </Button>
        )}
      />
      <section className="management-card" aria-labelledby="completed-session-filters">
        <div className="management-card__heading">
          <div>
            <h2 id="completed-session-filters">Search and date range</h2>
            <p>Filters run on the server and use café-local dates in Asia/Dhaka.</p>
          </div>
        </div>
        <form className="management-form" onSubmit={applyFilters}>
          <div className="management-form-grid">
            <FormField
              id="completed-session-search"
              label="Customer or guest name"
              maxLength={100}
              value={filters.search}
              onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
            />
            <FormField
              id="completed-session-from"
              label="From date (Dhaka)"
              type="date"
              value={filters.fromDate}
              onChange={(event) => setFilters((current) => ({ ...current, fromDate: event.target.value }))}
            />
            <FormField
              id="completed-session-to"
              label="To date (Dhaka)"
              type="date"
              value={filters.toDate}
              onChange={(event) => setFilters((current) => ({ ...current, toDate: event.target.value }))}
            />
          </div>
          <div className="management-form__actions">
            <Button type="submit">Apply filters</Button>
          </div>
        </form>
      </section>
      {sessions.length === 0 ? (
        <section className="management-card">
          <div className="empty-state empty-state--compact">
            <h2>No completed sessions found</h2>
            <p>Try changing the name or date filters.</p>
          </div>
        </section>
      ) : (
        <section className="management-card" aria-label="Completed session results">
          <div className="session-card-grid">
            {sessions.map((session) => (
              <article className="session-card" key={session.id}>
                <div className="session-card__heading">
                  <div>
                    <h3>{session.customer?.name || session.guestName || 'Guest session'}</h3>
                    <p>{session.station?.stationNumber || 'Station unavailable'} · {session.categoryNameSnapshot || session.station?.category?.name || 'Category unavailable'}</p>
                  </div>
                  <StatusPill status="COMPLETED" />
                </div>
                <dl className="session-details">
                  <div><dt>Started</dt><dd>{formatDateTime(session.startAt)}</dd></div>
                  <div><dt>Ended</dt><dd>{formatDateTime(session.endAt)}</dd></div>
                  <div><dt>Duration</dt><dd>{formatDuration(session.durationMinutes)}</dd></div>
                  <div><dt>Final charge</dt><dd>{formatMoney(session.totalCharge)}</dd></div>
                  <div>
                    <dt>Paid</dt>
                    <dd>{session.paymentBalance ? formatMoney(session.paymentBalance.amountPaid) : 'Unavailable'}</dd>
                  </div>
                  <div>
                    <dt>Outstanding</dt>
                    <dd>{session.paymentBalance ? formatMoney(session.paymentBalance.outstanding) : 'Unavailable'}</dd>
                  </div>
                </dl>
                <div className="management-row-actions">
                  <Button
                    type="button"
                    className="button--secondary button--small"
                    onClick={() => showDetails(session)}
                  >
                    Session details
                  </Button>
                  <Link
                    className="button button--small"
                    to={`/${role.toLowerCase()}/payments?sessionId=${encodeURIComponent(session.id)}`}
                  >
                    Payment details
                  </Link>
                </div>
              </article>
            ))}
          </div>
          {pagination && pagination.totalPages > 1 && (
            <div className="management-form__actions completed-session-pagination">
              <Button
                type="button"
                className="button--secondary"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} sessions</span>
              <Button
                type="button"
                className="button--secondary"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </section>
      )}
      {detailsError && <p className="field-error" role="alert">{detailsError}</p>}
      {selectedSession && (
        <section className="management-card" aria-labelledby="completed-session-details">
          <div className="management-card__heading">
            <div>
              <h2 id="completed-session-details">Session details</h2>
              <p>{selectedSession.customer?.name || selectedSession.guestName || 'Guest session'} · {selectedSession.station?.stationNumber}</p>
            </div>
            <Button
              type="button"
              className="button--secondary button--small"
              onClick={() => setSelectedSession(null)}
            >
              Close
            </Button>
          </div>
          <dl className="session-details">
            <div><dt>Category</dt><dd>{selectedSession.categoryNameSnapshot || selectedSession.station?.category?.name || 'Unavailable'}</dd></div>
            <div><dt>Guest contact</dt><dd>{selectedSession.guestContact || 'Not recorded'}</dd></div>
            <div><dt>Applied hourly rate</dt><dd>{formatMoney(selectedSession.appliedHourlyRate)}</dd></div>
            <div><dt>Billable 30-minute blocks</dt><dd>{selectedSession.billing?.billableBlocks ?? 'Historical charge'}</dd></div>
            <div><dt>Calculated before rounding</dt><dd>{selectedSession.billing?.calculatedCharge ? formatMoney(selectedSession.billing.calculatedCharge) : 'Historical charge'}</dd></div>
            <div><dt>Final charge</dt><dd>{formatMoney(selectedSession.totalCharge)}</dd></div>
          </dl>
        </section>
      )}
    </div>
  );
}
