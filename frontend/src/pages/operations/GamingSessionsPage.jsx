import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../../components/Button.jsx';
import FeedbackMessage from '../../components/FeedbackMessage.jsx';
import FormField from '../../components/FormField.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import CustomerSearch from '../../components/CustomerSearch.jsx';
import {
  completeSession,
  getActiveSessions,
  getSession,
  getStations,
  lookupCustomerPayments,
  startSession,
  updateSessionEstimate,
} from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';
import { dhakaDateTimeInputToIso } from '../../utils/cafeDateTime.js';

const initialForm = {
  stationId: '',
  sessionType: 'guest',
  customerId: '',
  reservationId: '',
  guestName: '',
  guestContact: '',
  estimatedEndAt: '',
};

function sessionCustomer(session) {
  return session.customer?.name || session.guestName || 'Guest session';
}

function getCustomerPaymentIdentity(customer) {
  if (customer.type === 'registered') {
    return { type: 'registered', customerId: customer.id };
  }
  return {
    type: 'guest',
    guestName: customer.name,
    ...(customer.contactNumber ? { guestContact: customer.contactNumber } : {}),
    reservationIds: customer.reservationIds || [],
    holdIds: customer.holdIds || [],
    sessionIds: customer.sessionIds || [],
  };
}

function CustomerSessionHistory({ customer, records, loading, error }) {
  if (!customer) return null;
  const reservations = customer.eligibleReservations || [];
  const sessions = customer.relevantSessions || [];
  if (reservations.length === 0 && sessions.length === 0) return null;

  function getBalance(type, id) {
    return records?.find((record) => record.type === type && record.targetId === id);
  }

  function balanceLabel(payment) {
    if (loading) return 'Loading…';
    if (error) return 'Unavailable';
    if (!records) return '—';
    return `${payment?.outstanding || '0.00'} BDT`;
  }

  function paymentStatusLabel(payment) {
    if (loading) return 'Loading payment status…';
    if (error) return 'Payment status unavailable';
    if (!records) return '—';
    return payment?.paymentStatus || 'No outstanding payment';
  }

  return (
    <div className="customer-payment-records" aria-label="Selected customer reservations and sessions">
      {reservations.map((reservation) => {
        const payment = getBalance('reservation', reservation.id);
        return (
          <article className="session-card" key={`reservation:${reservation.id}`}>
            <h3>Confirmed reservation · {reservation.station?.stationNumber || reservation.stationId}</h3>
            <p>{reservation.categoryNameSnapshot || reservation.station?.category?.name || 'Category'} · {formatDateTime(reservation.startAt)} – {formatDateTime(reservation.endAt)}</p>
            <p>Status: {reservation.status} · Balance: {balanceLabel(payment)}</p>
            <p className="muted-copy">{paymentStatusLabel(payment)}</p>
          </article>
        );
      })}
      {sessions.map((session) => {
        const payment = getBalance('session', session.id);
        return (
          <article className="session-card" key={`session:${session.id}`}>
            <h3>{session.status} session · {session.station?.stationNumber || session.stationId}</h3>
            <p>{session.categoryNameSnapshot || session.station?.category?.name || 'Category'} · {formatDateTime(session.startAt)}{session.endAt ? ` – ${formatDateTime(session.endAt)}` : ''}</p>
            <p>Status: {session.status} · Balance: {balanceLabel(payment)}</p>
            <p className="muted-copy">{paymentStatusLabel(payment)}</p>
          </article>
        );
      })}
    </div>
  );
}

function getSessionFormErrors(form, selectedCustomer) {
  const errors = {};
  if (!form.stationId) errors.stationId = 'Select an available station.';
  if (!dhakaDateTimeInputToIso(form.estimatedEndAt)) {
    errors.estimatedEndAt = 'Enter a valid estimated end time in Asia/Dhaka.';
  } else if (Date.parse(dhakaDateTimeInputToIso(form.estimatedEndAt)) <= Date.now()) {
    errors.estimatedEndAt = 'Estimated end time must be in the future.';
  }
  if (['customer', 'reservation'].includes(form.sessionType) && !selectedCustomer) {
    errors.customerId = 'Search for and select a customer or guest.';
  }
  if (form.sessionType === 'reservation' && !form.reservationId) {
    errors.reservationId = 'Select a confirmed reservation.';
  }
  if (form.sessionType === 'guest' && !form.guestName.trim()) {
    errors.guestName = 'Enter the guest name.';
  }
  if (form.guestContact.trim().length > 100) {
    errors.guestContact = 'Guest contact must be at most 100 characters.';
  }
  return errors;
}

function SessionDetails({ session }) {
  const minutes = Number(session.durationMinutes);
  return (
    <dl className="session-details">
      <div>
        <dt>Customer / guest</dt>
        <dd>{sessionCustomer(session)}</dd>
      </div>
      {session.guestContact && (
        <div>
          <dt>Guest contact</dt>
          <dd>{session.guestContact}</dd>
        </div>
      )}
      <div>
        <dt>Started</dt>
        <dd><time dateTime={session.startAt}>{formatDateTime(session.startAt)}</time></dd>
      </div>
      <div>
        <dt>Estimated end</dt>
        <dd>{session.estimatedEndAt
          ? <time dateTime={session.estimatedEndAt}>{formatDateTime(session.estimatedEndAt)}</time>
          : 'Not set'}
        </dd>
      </div>
      <div>
        <dt>Applied hourly rate</dt>
        <dd>{formatMoney(session.appliedHourlyRate)}</dd>
      </div>
      {session.endAt && (
        <div>
          <dt>Completed</dt>
          <dd><time dateTime={session.endAt}>{formatDateTime(session.endAt)}</time></dd>
        </div>
      )}
      {Number.isFinite(minutes) && (
        <div>
          <dt>Actual duration</dt>
          <dd>{minutes.toFixed(2)} minutes</dd>
        </div>
      )}
      {session.totalCharge !== null && session.totalCharge !== undefined && (
        <div>
          <dt>Final charge</dt>
          <dd>{formatMoney(session.totalCharge)}</dd>
        </div>
      )}
      {session.reservationId && (
        <div>
          <dt>Reservation</dt>
          <dd>{session.reservationId}</dd>
        </div>
      )}
    </dl>
  );
}

export default function GamingSessionsPage({ role = 'EMPLOYEE' }) {
  const navigate = useNavigate();
  const isOwner = role === 'OWNER';
  const [activeSessions, setActiveSessions] = useState(null);
  const [stations, setStations] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(initialForm);
  const [formErrors, setFormErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [busySessionId, setBusySessionId] = useState('');
  const [confirmCompleteId, setConfirmCompleteId] = useState('');
  const [actionError, setActionError] = useState('');
  const [details, setDetails] = useState(null);
  const [detailsError, setDetailsError] = useState('');
  const [estimateInputs, setEstimateInputs] = useState({});
  const [estimateErrors, setEstimateErrors] = useState({});
  const [customerPaymentRecords, setCustomerPaymentRecords] = useState(null);
  const [customerPaymentLoading, setCustomerPaymentLoading] = useState(false);
  const [customerPaymentError, setCustomerPaymentError] = useState('');
  const customerPaymentRequest = useRef(0);
  const customerPaymentRequests = useRef(new Set());

  useEffect(() => {
    let active = true;
    setActiveSessions(null);
    setLoadError('');

    Promise.all([
      getActiveSessions(),
      getStations(),
    ])
      .then(([activeItems, stationItems]) => {
        if (!active) return;
        setActiveSessions(activeItems);
        setStations(stationItems);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const availableStations = useMemo(
    () => stations.filter((station) => station.status === 'AVAILABLE'),
    [stations],
  );
  const confirmedReservations = useMemo(
    () => (selectedCustomer?.eligibleReservations || []).filter((reservation) => (
      reservation.status === 'CONFIRMED' &&
      Date.parse(reservation.endAt) > Date.now()
    )),
    [selectedCustomer],
  );

  function updateForm(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    if (['guestName', 'guestContact'].includes(name)) setSelectedCustomer(null);
    setFormErrors((current) => ({ ...current, [name]: undefined }));
    setFormError('');
  }

  function updateSessionType(event) {
    const sessionType = event.target.value;
    setForm((current) => ({
      ...initialForm,
      sessionType,
      ...(sessionType === 'reservation' ? { reservationId: current.reservationId } : {}),
    }));
    setSelectedCustomer(null);
    customerPaymentRequest.current += 1;
    setCustomerPaymentRecords(null);
    setCustomerPaymentError('');
    setCustomerPaymentLoading(false);
    setFormErrors({});
    setFormError('');
  }

  async function selectSessionCustomer(customer) {
    if (customer) {
      const requestKey = `${customer.type}:${customer.id}`;
      if (customerPaymentRequests.current.has(requestKey)) return;
      customerPaymentRequests.current.add(requestKey);
    }
    const requestId = ++customerPaymentRequest.current;
    setSelectedCustomer(customer);
    setCustomerPaymentRecords(null);
    setCustomerPaymentError('');
    if (!customer) {
      setCustomerPaymentLoading(false);
      return;
    }

    const requestKey = `${customer.type}:${customer.id}`;
    setCustomerPaymentLoading(true);
    try {
      const records = await lookupCustomerPayments(getCustomerPaymentIdentity(customer));
      if (requestId === customerPaymentRequest.current) {
        setCustomerPaymentRecords(records);
      }
    } catch (error) {
      if (requestId === customerPaymentRequest.current) {
        setCustomerPaymentError(getApiErrorMessage(error));
      }
    } finally {
      customerPaymentRequests.current.delete(requestKey);
      if (requestId === customerPaymentRequest.current) {
        setCustomerPaymentLoading(false);
      }
    }
  }

  async function handleStart(event) {
    event.preventDefault();
    const errors = getSessionFormErrors(form, selectedCustomer);
    const selectedReservation = confirmedReservations.find(
      (reservation) => reservation.id === form.reservationId,
    );
    if (form.sessionType === 'reservation' && selectedReservation) {
      setForm((current) => ({ ...current, stationId: selectedReservation.stationId }));
    }
    if (form.sessionType === 'reservation' && !selectedReservation) {
      errors.reservationId = 'Select a current confirmed reservation.';
    }
    setFormErrors(errors);
    setFormError('');
    setSuccessMessage('');
    if (Object.keys(errors).length > 0) return;

    const stationId = form.sessionType === 'reservation'
      ? selectedReservation.stationId
      : form.stationId;
    const payload = {
      stationId,
      estimatedEndAt: dhakaDateTimeInputToIso(form.estimatedEndAt),
      ...(form.sessionType === 'reservation'
        ? { reservationId: form.reservationId }
        : form.sessionType === 'customer'
          ? { customerId: selectedCustomer.id }
          : {
              guestName: form.guestName.trim(),
              ...(form.guestContact.trim() ? { guestContact: form.guestContact.trim() } : {}),
            }),
    };

    setIsStarting(true);
    try {
      const session = await startSession(payload);
      setActiveSessions((current) => [session, ...(current || [])]);
      setStations((current) => current.map((station) => (
        station.id === session.stationId ? { ...station, status: 'IN_USE' } : station
      )));
      setForm(initialForm);
      setSelectedCustomer(null);
      customerPaymentRequest.current += 1;
      setCustomerPaymentRecords(null);
      setFormErrors({});
      setSuccessMessage('Gaming session started. The backend saved the applicable rate snapshot.');
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setIsStarting(false);
    }
  }

  async function handleEstimateUpdate(session) {
    const value = estimateInputs[session.id] || '';
    const isoValue = dhakaDateTimeInputToIso(value);
    const error = !isoValue
      ? 'Enter a valid estimated end time.'
      : Date.parse(isoValue) <= Date.now()
        ? 'Estimated end time must be in the future.'
        : '';
    setEstimateErrors((current) => ({ ...current, [session.id]: error }));
    setActionError('');
    if (error) return;

    setBusySessionId(session.id);
    try {
      const updated = await updateSessionEstimate(session.id, isoValue);
      setActiveSessions((current) => current.map((item) => item.id === updated.id ? updated : item));
      setEstimateInputs((current) => ({ ...current, [session.id]: '' }));
      setSuccessMessage('Estimated end time updated.');
    } catch (requestError) {
      setActionError(getApiErrorMessage(requestError));
    } finally {
      setBusySessionId('');
    }
  }

  async function handleComplete(session) {
    setBusySessionId(session.id);
    setActionError('');
    try {
      const completed = await completeSession(session.id);
      setActiveSessions((current) => current.filter((item) => item.id !== completed.id));
      setStations((current) => current.map((station) => (
        station.id === completed.stationId ? { ...station, status: 'AVAILABLE' } : station
      )));
      setConfirmCompleteId('');
      setSuccessMessage('Session completed. The displayed duration and charge are from the backend.');
      setDetails(completed);
      navigate(`/${role.toLowerCase()}/payments?sessionId=${encodeURIComponent(completed.id)}`);
    } catch (requestError) {
      setActionError(getApiErrorMessage(requestError));
    } finally {
      setBusySessionId('');
    }
  }

  async function showDetails(session) {
    setDetails(null);
    setDetailsError('');
    try {
      setDetails(await getSession(session.id));
    } catch (error) {
      setDetailsError(getApiErrorMessage(error));
    }
  }

  function renderSessionCard(session, active) {
    return (
      <article className="session-card" key={session.id}>
        <div className="session-card__heading">
          <div>
            <h3>{session.station?.stationNumber || 'Station unavailable'}</h3>
            <p>{sessionCustomer(session)}</p>
          </div>
          <StatusPill status={session.status} />
        </div>
        <SessionDetails session={session} />
        <div className="management-row-actions">
          <Button
            className="button--secondary button--small"
            type="button"
            onClick={() => showDetails(session)}
          >
            View latest details
          </Button>
          {!active && (
            <Link
              className="button button--secondary button--small"
              to={`/${role.toLowerCase()}/payments?sessionId=${encodeURIComponent(session.id)}`}
            >
              View payment
            </Link>
          )}
        </div>
        {active && (
          <div className="session-actions">
            <form
              className="session-estimate-form"
              onSubmit={(event) => {
                event.preventDefault();
                handleEstimateUpdate(session);
              }}
            >
              <FormField
                id={`session-estimate-${session.id}`}
                label="New estimated end (Dhaka)"
                type="datetime-local"
                value={estimateInputs[session.id] || ''}
                onChange={(event) => setEstimateInputs((current) => ({
                  ...current,
                  [session.id]: event.target.value,
                }))}
                error={estimateErrors[session.id]}
              />
              <Button
                className="button--secondary button--small"
                type="submit"
                disabled={busySessionId === session.id}
              >
                Update estimate
              </Button>
            </form>
            {confirmCompleteId === session.id ? (
              <div className="confirm-action">
                <span>Complete this session and calculate its final charge?</span>
                <Button
                  className="button--danger button--small"
                  type="button"
                  disabled={busySessionId === session.id}
                  onClick={() => handleComplete(session)}
                >
                  {busySessionId === session.id ? 'Completing…' : 'Confirm completion'}
                </Button>
                <Button
                  className="button--secondary button--small"
                  type="button"
                  onClick={() => setConfirmCompleteId('')}
                  disabled={busySessionId === session.id}
                >
                  Keep active
                </Button>
              </div>
            ) : (
              <Button
                className="button--secondary button--small"
                type="button"
                onClick={() => setConfirmCompleteId(session.id)}
              >
                Complete session
              </Button>
            )}
          </div>
        )}
      </article>
    );
  }

  return (
    <section className="page-section">
      <PageHeading
        eyebrow={isOwner ? 'Owner operations' : 'Café operations'}
        title="Gaming sessions"
        description="Start and complete sessions using backend rate snapshots and billing rules."
        actions={(
          <Button
            className="button--secondary button--small"
            type="button"
            disabled={activeSessions === null && !loadError}
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Refresh
          </Button>
        )}
      />
      <FeedbackMessage message={loadError} />
      <FeedbackMessage message={formError} />
      <FeedbackMessage message={actionError} />
      <FeedbackMessage message={successMessage} type="success" />
      {activeSessions === null && !loadError && (
        <div className="management-state" role="status">Loading session operations…</div>
      )}
      {activeSessions !== null && (
        <>
          <section className="management-card" aria-labelledby="start-session-title">
            <div className="management-card__heading">
              <div>
                <h2 id="start-session-title">Start a session</h2>
                <p>Reservation-linked sessions inherit their saved rate; walk-ins snapshot the current station rate.</p>
              </div>
            </div>
            <form className="management-form" onSubmit={handleStart} noValidate>
              <div className="management-form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="session-type">Session type</label>
                  <select
                    className="input"
                    id="session-type"
                    value={form.sessionType}
                    onChange={updateSessionType}
                  >
                    <option value="guest">Walk-in guest</option>
                    <option value="customer">Registered customer</option>
                    <option value="reservation">Confirmed reservation</option>
                  </select>
                </div>
                {form.sessionType === 'reservation' ? (
                  <div>
                    <CustomerSearch
                      mode="all"
                      label="Search customer by email/contact or guest by name/contact"
                      selectedId={selectedCustomer?.id || ''}
                      onSelect={(customer) => {
                        void selectSessionCustomer(customer);
                        if (!customer) {
                          setForm((current) => ({ ...current, reservationId: '', stationId: '' }));
                        } else {
                          setForm((current) => ({ ...current, reservationId: '' }));
                          setFormErrors((current) => ({
                            ...current,
                            customerId: undefined,
                            reservationId: undefined,
                          }));
                        }
                      }}
                    />
                    {customerPaymentLoading && <p className="muted-copy" role="status">Loading reservation and session balances…</p>}
                    {customerPaymentError && <FeedbackMessage message={customerPaymentError} />}
                    <CustomerSessionHistory
                      customer={selectedCustomer}
                      records={customerPaymentRecords}
                      loading={customerPaymentLoading}
                      error={customerPaymentError}
                    />
                    {selectedCustomer && (
                      <div className="form-field">
                        <label className="form-label" htmlFor="session-reservation">
                          Eligible confirmed reservation for {selectedCustomer.name}
                        </label>
                        <select
                          className={`input${formErrors.reservationId ? ' input--invalid' : ''}`}
                          id="session-reservation"
                          name="reservationId"
                          value={form.reservationId}
                          onChange={(event) => {
                            const selected = confirmedReservations.find(
                              (item) => item.id === event.target.value,
                            );
                            setForm((current) => ({
                              ...current,
                              reservationId: event.target.value,
                              stationId: selected?.stationId || '',
                            }));
                            setFormErrors((current) => ({ ...current, reservationId: undefined }));
                          }}
                          aria-invalid={Boolean(formErrors.reservationId)}
                        >
                          <option value="">Select a confirmed reservation</option>
                          {confirmedReservations.map((reservation) => (
                            <option key={reservation.id} value={reservation.id}>
                              {reservation.station?.stationNumber || reservation.stationId} · {reservation.categoryNameSnapshot || reservation.station?.category?.name || 'Category'} · {formatDateTime(reservation.startAt)}–{formatDateTime(reservation.endAt)} · {reservation.status}
                            </option>
                          ))}
                        </select>
                        {confirmedReservations.length === 0 && (
                          <p className="muted-copy">This customer has no eligible upcoming confirmed reservations.</p>
                        )}
                        {formErrors.reservationId && <p className="field-error">{formErrors.reservationId}</p>}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="form-field">
                    <label className="form-label" htmlFor="session-station">Available station</label>
                    <select
                      className={`input${formErrors.stationId ? ' input--invalid' : ''}`}
                      id="session-station"
                      name="stationId"
                      value={form.stationId}
                      onChange={updateForm}
                      aria-invalid={Boolean(formErrors.stationId)}
                    >
                      <option value="">Select an available station</option>
                      {availableStations.map((station) => (
                        <option key={station.id} value={station.id}>
                          {station.stationNumber} · {station.category?.name || 'Station'}
                        </option>
                      ))}
                    </select>
                    {formErrors.stationId && <p className="field-error">{formErrors.stationId}</p>}
                  </div>
                )}
                {form.sessionType === 'customer' && (
                  <CustomerSearch
                    mode="registered"
                    label="Search customer by email or contact number"
                    selectedId={selectedCustomer?.id || ''}
                    onSelect={(customer) => {
                      setSelectedCustomer(customer);
                      if (!customer) return;
                      setFormErrors((current) => ({ ...current, customerId: undefined }));
                    }}
                  />
                )}
                {form.sessionType === 'guest' && (
                  <>
                    <CustomerSearch
                      mode="guest"
                      label="Find an existing guest by name or contact"
                      selectedId={selectedCustomer?.type === 'guest' ? selectedCustomer.id : ''}
                      onSelect={(guest) => {
                        void selectSessionCustomer(guest);
                        if (!guest) return;
                        setForm((current) => ({
                          ...current,
                          guestName: guest.name,
                          guestContact: guest.contactNumber || '',
                        }));
                        setFormErrors((current) => ({
                          ...current,
                          guestName: undefined,
                        }));
                      }}
                    />
                    <FormField
                      id="session-guest-name"
                      label="Guest name"
                      name="guestName"
                      maxLength={100}
                      value={form.guestName}
                      onChange={updateForm}
                      error={formErrors.guestName}
                    />
                    <FormField
                      id="session-guest-contact"
                      label="Guest contact (optional)"
                      name="guestContact"
                      maxLength={100}
                      value={form.guestContact}
                      onChange={updateForm}
                      error={formErrors.guestContact}
                    />
                  </>
                )}
                <FormField
                  id="session-estimated-end"
                  label="Estimated end time (Dhaka)"
                  type="datetime-local"
                  name="estimatedEndAt"
                  value={form.estimatedEndAt}
                  onChange={updateForm}
                  error={formErrors.estimatedEndAt}
                  required
                />
              </div>
              {availableStations.length === 0 && form.sessionType !== 'reservation' && (
                <p className="muted-copy">There are no currently available stations.</p>
              )}
              <div className="management-form__actions">
                <Button type="submit" disabled={isStarting}>
                  {isStarting ? 'Starting…' : 'Start session'}
                </Button>
              </div>
            </form>
          </section>

          <section className="management-card session-list-card" aria-labelledby="active-sessions-title">
            <div className="management-card__heading">
              <div>
                <h2 id="active-sessions-title">Active sessions</h2>
                <p>Current active sessions and their backend-calculated rate snapshots.</p>
              </div>
            </div>
            {activeSessions.length === 0 ? (
              <div className="empty-state empty-state--compact">
                <h3>No active sessions</h3>
                <p>New walk-in or reservation-linked sessions will appear here.</p>
              </div>
            ) : (
              <div className="session-card-grid">
                {activeSessions.map((session) => renderSessionCard(session, true))}
              </div>
            )}
          </section>

          <section className="management-card session-list-card" aria-labelledby="completed-sessions-link">
            <div className="management-card__heading">
              <div>
                <h2 id="completed-sessions-link">Completed sessions</h2>
                <p>Completed sessions have a separate searchable history and payment view.</p>
              </div>
              <Link className="button button--secondary" to={`/${role.toLowerCase()}/completed-sessions`}>
                Open completed sessions
              </Link>
            </div>
          </section>
          {detailsError && <FeedbackMessage message={detailsError} />}
          {details && (
            <section className="management-card" aria-labelledby="selected-session-title">
              <div className="management-card__heading">
                <div>
                  <h2 id="selected-session-title">Session details</h2>
                  <p>{details.id}</p>
                </div>
                <Button
                  className="button--secondary button--small"
                  type="button"
                  onClick={() => setDetails(null)}
                >
                  Close
                </Button>
              </div>
              <SessionDetails session={details} />
            </section>
          )}
        </>
      )}
    </section>
  );
}
