import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/Button.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import FeedbackMessage from '../../components/FeedbackMessage.jsx';
import FormField from '../../components/FormField.jsx';
import LoadingState from '../../components/LoadingState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  cancelReservation,
  checkReservationAvailability,
  createReservationHold,
  getCategories,
  getReservationHold,
  getReservations,
  getStations,
  submitHoldPayment,
} from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';
import { dhakaDateTimeInputToIso, getReservationIntervalErrors } from '../../utils/cafeDateTime.js';
import { getPublicBusinessHours } from '../../services/publicService.js';
import {
  clearPendingCustomerHoldRequest,
  customerHoldStorageKey,
  getOrCreateCustomerHoldRequest,
  loadSavedCustomerHold,
  saveCustomerHold,
} from '../../utils/guestBookingState.js';

const onlineMethods = ['BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'];
const initialForm = { stationId: '', startAt: '', endAt: '' };

function holdCanReceivePayment(hold) {
  if (!hold || hold.status !== 'ACTIVE') return false;
  return !(hold.payments || []).some(
    (payment) => ['PENDING', 'VERIFIED', 'LATE_MANUAL_HANDLING'].includes(payment.verificationStatus),
  );
}

export default function CustomerReservationsPage() {
  const { user } = useAuth();
  const [reservations, setReservations] = useState(null);
  const [stations, setStations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [businessHours, setBusinessHours] = useState(undefined);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(initialForm);
  const [formErrors, setFormErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [availability, setAvailability] = useState(null);
  const [hold, setHold] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('BKASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const holdCreationRef = useRef(false);
  const paymentSubmissionRef = useRef(false);
  const holdRequestRef = useRef(null);

  useEffect(() => {
    let active = true;
    setReservations(null);
    setLoadError('');
    Promise.all([getReservations(), getStations(), getCategories(), getPublicBusinessHours()])
      .then(([reservationList, stationList, categoryList, hours]) => {
        if (!active) return;
        setReservations(reservationList);
        setStations(stationList);
        setCategories(categoryList);
        setBusinessHours(hours);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    const saved = loadSavedCustomerHold(sessionStorage);
    if (!saved || saved.customerId !== user?.id) return undefined;
    let active = true;
    getReservationHold(saved.holdId)
      .then((savedHold) => {
        if (active) setHold(savedHold);
      })
      .catch((error) => {
        if (!active) return;
        if (error.response?.status === 404) sessionStorage.removeItem(customerHoldStorageKey);
        setPaymentError(getApiErrorMessage(error));
      });
    return () => { active = false; };
  }, [user?.id]);

  const bookableStations = useMemo(
    () => {
      const activeCategoryIds = new Set(
        categories.filter((category) => category.isActive).map((category) => category.id),
      );
      return stations.filter((station) => (
        activeCategoryIds.has(station.categoryId) &&
        ['AVAILABLE', 'IN_USE'].includes(station.status)
      ));
    },
    [stations, categories],
  );
  const stationById = useMemo(
    () => new Map(stations.map((station) => [station.id, station])),
    [stations],
  );
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );
  const sortedReservations = useMemo(
    () => [...(reservations || [])].sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt)),
    [reservations],
  );

  function updateForm(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFormErrors((current) => ({ ...current, [name]: undefined }));
    setAvailability(null);
    setFormError('');
    setFormSuccess('');
  }

  function validateForm() {
    const errors = getReservationIntervalErrors(form.startAt, form.endAt);
    if (!businessHours) {
      errors.startAt = 'Business hours are not configured. Please contact the café before booking.';
    } else if (form.startAt && form.endAt && (
      form.startAt.slice(0, 10) !== form.endAt.slice(0, 10) ||
      form.startAt.slice(11, 16) < businessHours.opensAt ||
      form.endAt.slice(11, 16) > businessHours.closesAt
    )) {
      errors.endAt = `Reservation must be within café hours (${businessHours.opensAt}–${businessHours.closesAt} Asia/Dhaka).`;
    }
    if (!form.stationId) errors.stationId = 'Select a station.';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function checkAvailability() {
    if (!validateForm()) return;
    setIsChecking(true);
    setFormError('');
    setAvailability(null);
    try {
      const result = await checkReservationAvailability({
        stationId: form.stationId,
        startAt: dhakaDateTimeInputToIso(form.startAt),
        endAt: dhakaDateTimeInputToIso(form.endAt),
      });
      setAvailability(result);
      if (!result.available) {
        setFormError('This station is not available for the selected time. Choose another time or station.');
      }
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setIsChecking(false);
    }
  }

  async function createHold(event) {
    event.preventDefault();
    if (holdCreationRef.current) return;
    if (!validateForm()) return;
    if (!globalThis.crypto?.randomUUID) {
      setFormError('This browser cannot securely create a reservation request key.');
      return;
    }
    holdCreationRef.current = true;
    setBusyAction('create-hold');
    setFormError('');
    setFormSuccess('');
    try {
      const details = {
        stationId: form.stationId,
        startAt: dhakaDateTimeInputToIso(form.startAt),
        endAt: dhakaDateTimeInputToIso(form.endAt),
      };
      const pending = getOrCreateCustomerHoldRequest(
        details,
        user.id,
        holdRequestRef.current,
        sessionStorage,
        () => globalThis.crypto.randomUUID(),
      );
      holdRequestRef.current = pending;
      const created = await createReservationHold(details, pending.requestKey);
      setHold(created);
      saveCustomerHold(sessionStorage, user.id, created.id);
      clearPendingCustomerHoldRequest(sessionStorage);
      holdRequestRef.current = null;
      setPaymentReference('');
      setPaymentError('');
      setPaymentSuccess('');
      setAvailability(null);
      setFormSuccess('Temporary hold created. Submit the required advance payment before it expires.');
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      holdCreationRef.current = false;
      setBusyAction('');
    }
  }

  async function refreshHold() {
    if (!hold) return;
    setBusyAction('refresh-hold');
    setPaymentError('');
    try {
      const refreshed = await getReservationHold(hold.id);
      setHold(refreshed);
      if (refreshed.reservationId) setReloadKey((key) => key + 1);
    } catch (error) {
      setPaymentError(getApiErrorMessage(error));
    } finally {
      setBusyAction('');
    }
  }

  async function handleSubmitAdvance(event) {
    event.preventDefault();
    if (paymentSubmissionRef.current) return;
    if (!hold || !paymentReference.trim()) {
      setPaymentError('Enter the transaction reference from your payment provider.');
      return;
    }
    paymentSubmissionRef.current = true;
    setBusyAction('submit-advance');
    setPaymentError('');
    setPaymentSuccess('');
    try {
      await submitHoldPayment(hold.id, {
        method: paymentMethod,
        reference: paymentReference.trim(),
      });
      await refreshHold();
      setPaymentSuccess('Advance proof submitted. The reservation remains pending until staff verifies the payment.');
      setPaymentReference('');
    } catch (error) {
      setPaymentError(getApiErrorMessage(error));
    } finally {
      paymentSubmissionRef.current = false;
      setBusyAction('');
    }
  }

  function startAnotherBooking() {
    setHold(null);
    setForm(initialForm);
    setAvailability(null);
    setPaymentReference('');
    setPaymentError('');
    setPaymentSuccess('');
    setFormSuccess('Your previous hold remains active until it expires; starting another booking does not cancel it.');
    holdRequestRef.current = null;
  }

  async function handleCancel(reservation) {
    if (!window.confirm('Cancel this future reservation? Customer-initiated cancellation may forfeit a verified advance payment.')) return;
    setBusyAction(reservation.id);
    setFormError('');
    try {
      await cancelReservation(reservation.id);
      setReservations((current) => current.map((item) => (
        item.id === reservation.id ? { ...item, status: 'CANCELLED' } : item
      )));
      setFormSuccess('Reservation cancelled. The backend applied the cancellation and advance-payment rules.');
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusyAction('');
    }
  }

  if (!reservations && loadError) {
    return (
      <ErrorState
        inline
        title="Reservations are unavailable"
        message={loadError}
        actionLabel="Try again"
        onAction={() => setReloadKey((key) => key + 1)}
      />
    );
  }
  if (!reservations) return <LoadingState inline label="Loading your reservations" />;

  const selectedStation = stationById.get(form.stationId);
  const activeHold = hold?.status === 'ACTIVE';

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Customer reservations"
        title="Reservations"
        description="Check availability, place a temporary hold, and submit advance-payment proof. Staff confirmation is required."
      />
      {businessHours && (
        <p className="muted-copy">Café hours: {businessHours.opensAt}–{businessHours.closesAt} Asia/Dhaka.</p>
      )}
      {businessHours === null && (
        <FeedbackMessage message="Business hours have not been configured. Please contact the café before booking." />
      )}
      <FeedbackMessage message={formError} />
      <FeedbackMessage message={formSuccess} type="success" />
      <section className="management-card" aria-labelledby="create-hold-heading">
        <div className="management-card__heading">
          <div>
            <h2 id="create-hold-heading">Find a station</h2>
            <p>Reservations are 30 minutes to 5 hours. All times are interpreted in Asia/Dhaka.</p>
          </div>
        </div>
        <form className="management-form" onSubmit={createHold}>
          <div className="management-form-grid">
            <div className="form-field">
              <label className="form-label" htmlFor="customer-reservation-station">Station</label>
              <select
                className={`input${formErrors.stationId ? ' input--invalid' : ''}`}
                id="customer-reservation-station"
                name="stationId"
                value={form.stationId}
                onChange={updateForm}
                aria-invalid={Boolean(formErrors.stationId)}
                aria-describedby={formErrors.stationId ? 'customer-reservation-station-error' : undefined}
                required
              >
                <option value="">Select a station</option>
                {bookableStations.map((station) => (
                  <option key={station.id} value={station.id}>
                    {station.stationNumber} · {station.category?.name || 'Station'} · {formatMoney(station.hourlyRateOverride ?? station.category?.baseHourlyRate)}/hr
                  </option>
                ))}
              </select>
              {formErrors.stationId && <p className="field-error" id="customer-reservation-station-error">{formErrors.stationId}</p>}
              {selectedStation?.status === 'IN_USE' && (
                <p className="field-help">The backend checks this station's active-session estimate before placing a hold.</p>
              )}
            </div>
            <FormField
              id="customer-reservation-start"
              name="startAt"
              label="Start time (Dhaka)"
              type="datetime-local"
              value={form.startAt}
              onChange={updateForm}
              error={formErrors.startAt}
              required
            />
            <FormField
              id="customer-reservation-end"
              name="endAt"
              label="End time (Dhaka)"
              type="datetime-local"
              value={form.endAt}
              onChange={updateForm}
              error={formErrors.endAt}
              required
            />
          </div>
          <div className="management-form__actions">
            <Button
              type="button"
              className="button--secondary"
              onClick={checkAvailability}
              disabled={isChecking || Boolean(busyAction)}
            >
              {isChecking ? 'Checking…' : 'Check availability'}
            </Button>
            <Button type="submit" disabled={Boolean(busyAction) || isChecking || activeHold || !availability?.available}>
              {busyAction === 'create-hold' ? 'Creating hold…' : 'Create temporary hold'}
            </Button>
          </div>
          {availability?.available && (
            <p className="inline-result" role="status">
              The station is currently available for these times. Availability is rechecked when the hold is created.
            </p>
          )}
          {availability && !availability.available && (
            <p className="field-error" role="alert">This station is not available for the selected time.</p>
          )}
        </form>
      </section>

      {hold && (
        <section className="management-card" aria-labelledby="active-hold-heading">
          <div className="management-card__heading">
            <div>
              <h2 id="active-hold-heading">Reservation hold</h2>
              <p>Hold ID: {hold.id}</p>
            </div>
            <Button
              type="button"
              className="button--secondary button--small"
              onClick={refreshHold}
              disabled={Boolean(busyAction)}
            >
              Refresh status
            </Button>
          </div>
          <dl className="profile-details payment-detail-grid">
            <div><dt>Status</dt><dd><StatusPill status={hold.status} /></dd></div>
            <div><dt>Estimated cost</dt><dd>{formatMoney(hold.estimatedCost)}</dd></div>
            <div><dt>Required advance</dt><dd>{formatMoney(hold.advanceAmount)}</dd></div>
            <div><dt>Rate snapshot</dt><dd>{formatMoney(hold.hourlyRateSnapshot)} per hour</dd></div>
            <div><dt>Expires</dt><dd>{formatDateTime(hold.expiresAt)}</dd></div>
            <div><dt>Scheduled time</dt><dd>{formatDateTime(hold.startAt)} – {formatDateTime(hold.endAt)}</dd></div>
          </dl>
          {hold.payments?.length > 0 && (
            <div className="payment-review-list">
              {hold.payments.map((payment) => (
                <div className="payment-review-item" key={payment.id}>
                  <span>{formatMoney(payment.amount)} · {payment.method} · Reference {payment.reference || 'not listed'}</span>
                  <StatusPill status={payment.verificationStatus} />
                </div>
              ))}
            </div>
          )}
          {hold.reservationId && (
            <FeedbackMessage
              type="success"
              message={`Reservation confirmed. Reference: ${hold.reservationId}`}
            />
          )}
          {hold.payments?.some((payment) => payment.verificationStatus === 'LATE_MANUAL_HANDLING') && (
            <FeedbackMessage
              message="Payment was submitted after hold expiry. Review it in My payments for the available late-payment options."
            />
          )}
          {holdCanReceivePayment(hold) && (
            <form className="management-form hold-payment-form" onSubmit={handleSubmitAdvance}>
              <h3>Submit advance-payment reference</h3>
              <p className="muted-copy">{hold.paymentInstructions}</p>
              <div className="management-form-grid management-form-grid--compact">
                <label className="form-field" htmlFor="hold-payment-method">
                  <span className="form-label">Payment method</span>
                  <select
                    className="input"
                    id="hold-payment-method"
                    value={paymentMethod}
                    onChange={(event) => setPaymentMethod(event.target.value)}
                  >
                    {onlineMethods.map((method) => <option key={method} value={method}>{method.replaceAll('_', ' ')}</option>)}
                  </select>
                </label>
                <FormField
                  id="hold-payment-reference"
                  label="Transaction reference"
                  maxLength={160}
                  value={paymentReference}
                  onChange={(event) => setPaymentReference(event.target.value)}
                  required
                />
              </div>
              <FeedbackMessage message={paymentError} />
              <FeedbackMessage message={paymentSuccess} type="success" />
              <div className="management-form__actions">
                <Button type="submit" disabled={Boolean(busyAction)}>
                  {busyAction === 'submit-advance' ? 'Submitting…' : 'Submit payment proof'}
                </Button>
              </div>
            </form>
          )}
          {!activeHold && !hold.reservationId && (
            <p className="muted-copy">This hold is no longer active. Check My payments for late-payment handling if a payment was submitted.</p>
          )}
          <Button
            type="button"
            className="button--secondary"
            onClick={startAnotherBooking}
            disabled={Boolean(busyAction)}
          >
            Book another reservation
          </Button>
        </section>
      )}

      <section className="management-card" aria-labelledby="my-reservations-heading">
        <div className="management-card__heading">
          <div>
            <h2 id="my-reservations-heading">My reservation history</h2>
            <p>Only reservations associated with your account are shown.</p>
          </div>
          <Button
            type="button"
            className="button--secondary button--small"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Refresh reservations
          </Button>
        </div>
        {sortedReservations.length === 0 ? (
          <div className="empty-state empty-state--compact">
            <h3>No reservations yet</h3>
            <p>Use the form above to check a station and request a temporary hold.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="management-table reservation-table">
              <thead>
                <tr>
                  <th scope="col">Station</th>
                  <th scope="col">Time (Asia/Dhaka)</th>
                  <th scope="col">Rate snapshot</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedReservations.map((reservation) => {
                  const station = stationById.get(reservation.stationId) || reservation.station;
                  const category = categoryById.get(station?.categoryId);
                  const canCancel = reservation.status === 'CONFIRMED' &&
                    Date.parse(reservation.startAt) > Date.now();
                  return (
                    <tr key={reservation.id}>
                      <td data-label="Station">{station?.stationNumber || 'Station unavailable'}</td>
                      <td data-label="Time (Asia/Dhaka)">
                        {formatDateTime(reservation.startAt)}<span className="table-secondary">to {formatDateTime(reservation.endAt)}</span>
                      </td>
                      <td data-label="Rate snapshot">{formatMoney(reservation.hourlyRateSnapshot ?? category?.baseHourlyRate)} / hr</td>
                      <td data-label="Status"><StatusPill status={reservation.status} /></td>
                      <td data-label="Actions">
                        {canCancel ? (
                          <Button
                            className="button--secondary button--small"
                            type="button"
                            onClick={() => handleCancel(reservation)}
                            disabled={Boolean(busyAction)}
                          >
                            Cancel reservation
                          </Button>
                        ) : <span className="muted-copy">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="dashboard-note">
        Reservation prices are saved by the backend as snapshots. Cancellation eligibility and any advance-payment forfeiture are enforced by the server. <Link to="/customer/payments">View payment history</Link>.
      </p>
    </div>
  );
}
