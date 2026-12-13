import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '../components/Button.jsx';
import CategoryImage from '../components/CategoryImage.jsx';
import FeedbackMessage from '../components/FeedbackMessage.jsx';
import FormField from '../components/FormField.jsx';
import LoadingState from '../components/LoadingState.jsx';
import PageHeading from '../components/PageHeading.jsx';
import StatusPill from '../components/StatusPill.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import {
  checkReservationAvailability,
  createReservationHold,
  getReservationHold,
  submitHoldPayment,
} from '../services/operationsService.js';
import {
  checkPublicAvailability,
  createGuestHold,
  getPublicBusinessHours,
  getPublicCategories,
  getPublicStations,
  getGuestHold,
  submitGuestHoldPayment,
} from '../services/publicService.js';
import { getApiErrorMessage } from '../utils/apiErrors.js';
import { dhakaDateTimeInputToIso } from '../utils/cafeDateTime.js';
import { formatDateTime, formatMoney } from '../utils/dashboardFormatters.js';
import {
  clearPendingCustomerHoldRequest,
  clearPendingGuestBookingRequest,
  customerHoldStorageKey,
  getOrCreateCustomerHoldRequest,
  getOrCreateGuestBookingRequest,
  loadSavedCustomerHold,
  loadSavedGuestBookings,
  saveCustomerHold,
  saveGuestBookings,
} from '../utils/guestBookingState.js';

const durationOptions = [30, 60, 90, 120, 150, 180, 210, 240, 270, 300];
const onlineMethods = ['BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'];

function calculateEndInput(startInput, durationMinutes) {
  if (!startInput || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startInput)) return '';
  const [date, time] = startInput.split('T');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const end = new Date(Date.UTC(year, month - 1, day, hour, minute + durationMinutes));
  return `${end.toISOString().slice(0, 10)}T${end.toISOString().slice(11, 16)}`;
}

function fitsBusinessHours(startInput, endInput, hours) {
  return Boolean(hours && startInput && endInput &&
    startInput.slice(0, 10) === endInput.slice(0, 10) &&
    startInput.slice(11, 16) >= hours.opensAt &&
    endInput.slice(11, 16) <= hours.closesAt);
}

export default function PublicBookingPage() {
  const [searchParams] = useSearchParams();
  const { status, user } = useAuth();
  const [categories, setCategories] = useState([]);
  const [businessHours, setBusinessHours] = useState(undefined);
  const [stations, setStations] = useState([]);
  const [categoryId, setCategoryId] = useState(searchParams.get('categoryId') || '');
  const [startInput, setStartInput] = useState('');
  const [duration, setDuration] = useState(60);
  const [stationId, setStationId] = useState('');
  const [bookingMode, setBookingMode] = useState(user?.role === 'CUSTOMER' ? 'account' : 'guest');
  const [guestName, setGuestName] = useState('');
  const [guestContact, setGuestContact] = useState('');
  const [hold, setHold] = useState(null);
  const [savedGuestBookings, setSavedGuestBookings] = useState(
    () => loadSavedGuestBookings(sessionStorage),
  );
  const [guestBooking, setGuestBooking] = useState(() => {
    const bookings = loadSavedGuestBookings(sessionStorage);
    return bookings[bookings.length - 1] || null;
  });
  const [savedGuestHolds, setSavedGuestHolds] = useState([]);
  const [availability, setAvailability] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('BKASH');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const guestRequestRef = useRef(null);
  const customerHoldRequestRef = useRef(null);
  const holdCreationRef = useRef(false);
  const paymentSubmissionRef = useRef(false);
  const [restoringCustomerHold, setRestoringCustomerHold] = useState(false);

  const endInput = useMemo(() => calculateEndInput(startInput, duration), [startInput, duration]);
  const startAt = useMemo(() => dhakaDateTimeInputToIso(startInput), [startInput]);
  const endAt = useMemo(() => dhakaDateTimeInputToIso(endInput), [endInput]);
  const selectedCategory = categories.find((category) => category.id === categoryId);
  const selectedStation = stations.find((station) => station.id === stationId);
  const hoursConfigured = businessHours !== null && businessHours !== undefined;
  const canBookWithAccount = status === 'authenticated' && user?.role === 'CUSTOMER';

  useEffect(() => {
    let active = true;
    Promise.all([getPublicCategories(), getPublicBusinessHours()])
      .then(([categoryList, hours]) => {
        if (!active) return;
        setCategories(categoryList);
        setBusinessHours(hours);
        setInitialLoading(false);
      })
      .catch((requestError) => {
        if (!active) return;
        setError(getApiErrorMessage(requestError));
        setInitialLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (user?.role === 'CUSTOMER') setBookingMode('account');
    else setBookingMode('guest');
  }, [user?.role]);

  useEffect(() => {
    if (!categoryId) {
      setStations([]);
      setStationId('');
      return undefined;
    }
    let active = true;
    setStations([]);
    setStationId('');
    getPublicStations(categoryId)
      .then((items) => {
        if (active) setStations(items);
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError));
      });
    return () => { active = false; };
  }, [categoryId]);

  useEffect(() => {
    if (status !== 'authenticated' || user?.role !== 'CUSTOMER') return undefined;
    const saved = loadSavedCustomerHold(sessionStorage);
    if (!saved || saved.customerId !== user.id) return undefined;

    let active = true;
    setRestoringCustomerHold(true);
    getReservationHold(saved.holdId)
      .then((savedHold) => {
        if (active && !guestBooking) setHold(savedHold);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.response?.status === 404) {
          sessionStorage.removeItem(customerHoldStorageKey);
        }
        setError(getApiErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setRestoringCustomerHold(false);
      });
    return () => { active = false; };
  }, [status, user?.id, user?.role]);

  useEffect(() => {
    if (savedGuestBookings.length === 0) {
      setSavedGuestHolds([]);
      return undefined;
    }
    let active = true;
    Promise.all(savedGuestBookings.map(async (booking) => {
      try {
        return {
          booking,
          hold: await getGuestHold(booking.holdId, booking.accessToken),
        };
      } catch (requestError) {
        return { booking, hold: null, error: getApiErrorMessage(requestError) };
      }
    })).then((items) => {
      if (!active) return;
      setSavedGuestHolds(items);
      const current = items.find((item) => item.booking.holdId === guestBooking?.holdId);
      if (current?.hold && !hold) setHold(current.hold);
    });
    return () => { active = false; };
  }, [savedGuestBookings, guestBooking?.holdId]);

  function updateTime(value) {
    setStartInput(value);
    setAvailability(null);
    setError('');
  }

  async function checkAvailability() {
    setError('');
    setAvailability(null);
    if (!hoursConfigured) {
      setError('Business hours have not been configured. Please contact the café before booking.');
      return;
    }
    if (!stationId || !startAt || !endAt) {
      setError('Choose a station, date and start time.');
      return;
    }
    if (!fitsBusinessHours(startInput, endInput, businessHours)) {
      setError('The selected reservation must start and end within café hours (Asia/Dhaka).');
      return;
    }
    setBusy(true);
    try {
      const result = await checkPublicAvailability({ stationId, startAt, endAt });
      setAvailability(result);
      if (!result.available) setError('That time is unavailable. Select another station or time.');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function createHold(event) {
    event.preventDefault();
    if (holdCreationRef.current) return;
    setError('');
    setSuccess('');
    if (!hoursConfigured) {
      setError('Business hours have not been configured. Please contact the café before booking.');
      return;
    }
    if (!stationId || !startAt || !endAt || !availability?.available) {
      setError('Check availability before creating a reservation hold.');
      return;
    }
    if (!fitsBusinessHours(startInput, endInput, businessHours)) {
      setError('The selected reservation must start and end within café hours (Asia/Dhaka).');
      return;
    }
    if (bookingMode === 'guest' && (!guestName.trim() || !guestContact.trim())) {
      setError('Guest name and contact number are required.');
      return;
    }
    holdCreationRef.current = true;
    setBusy(true);
    try {
      let created;
      if (bookingMode === 'account' && canBookWithAccount) {
        const request = { stationId, startAt, endAt };
        if (!globalThis.crypto?.randomUUID) {
          throw new Error('This browser cannot securely create a reservation request key.');
        }
        const pending = getOrCreateCustomerHoldRequest(
          request,
          user.id,
          customerHoldRequestRef.current,
          sessionStorage,
          () => globalThis.crypto.randomUUID(),
        );
        customerHoldRequestRef.current = pending;
        created = await createReservationHold(request, pending.requestKey);
        setHold(created);
        saveCustomerHold(sessionStorage, user.id, created.id);
        clearPendingCustomerHoldRequest(sessionStorage);
        customerHoldRequestRef.current = null;
      } else {
        if (!globalThis.crypto?.randomUUID) {
          throw new Error('This browser cannot securely create a guest booking token.');
        }
        const request = {
          stationId,
          startAt,
          endAt,
          guestName: guestName.trim(),
          guestContact: guestContact.trim(),
        };
        const pending = await getOrCreateGuestBookingRequest(
          request,
          guestRequestRef.current,
          sessionStorage,
          () => globalThis.crypto.randomUUID(),
        );
        guestRequestRef.current = pending;
        const { requestKey, accessToken } = pending;
        created = await createGuestHold({
          ...request,
        }, requestKey, accessToken);
        setHold(created);
        const saved = { holdId: created.id, accessToken };
        setGuestBooking(saved);
        const nextGuestBookings = saveGuestBookings(sessionStorage, [
          ...savedGuestBookings.filter((booking) => booking.holdId !== saved.holdId),
          saved,
        ]);
        setSavedGuestBookings(nextGuestBookings);
        clearPendingGuestBookingRequest(sessionStorage, requestKey);
        guestRequestRef.current = null;
      }
      setHold(created);
      setAvailability(null);
      setSuccess('A 10-minute reservation hold is ready. Submit the 30% advance payment reference for staff verification.');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      holdCreationRef.current = false;
      setBusy(false);
    }
  }

  async function refreshHold() {
    if (!hold) return;
    setBusy(true);
    try {
      const refreshed = guestBooking
        ? await getGuestHold(hold.id, guestBooking.accessToken)
        : await getReservationHold(hold.id);
      setHold(refreshed);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setBusy(false);
    }

  }

  function startAnotherBooking() {
    setHold(null);
    setGuestBooking(null);
    setAvailability(null);
    setStartInput('');
    setStationId('');
    setSuccess('');
    setError('');
    guestRequestRef.current = null;
    customerHoldRequestRef.current = null;
  }

  async function submitPayment(event) {
    event.preventDefault();
    if (paymentSubmissionRef.current) return;
    if (!hold || !reference.trim()) {
      setError('Enter the transaction reference from your payment provider.');
      return;
    }
    paymentSubmissionRef.current = true;
    setBusy(true);
    setError('');
    try {
      const details = { method: paymentMethod, reference: reference.trim() };
      if (guestBooking) {
        await submitGuestHoldPayment(hold.id, details, guestBooking.accessToken);
      } else {
        await submitHoldPayment(hold.id, details);
      }
      setReference('');
      setSuccess('Payment reference submitted. The reservation is confirmed only after staff verifies payment.');
      await refreshHold();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      paymentSubmissionRef.current = false;
      setBusy(false);
    }
  }

  const activeHold = hold?.status === 'ACTIVE';

  if (initialLoading) return <LoadingState label="Loading reservation options" />;

  return (
    <main className="public-site public-site--booking">
      <header className="public-header">
        <Link to="/" aria-label="PlaySphere home"><span className="brand">PlaySphere</span></Link>
        <nav aria-label="Booking navigation">
          {canBookWithAccount
            ? <span>Signed in as {user.name}</span>
            : <Link to="/login">Sign in to use an account</Link>}
          <Link to="/">Back to categories</Link>
        </nav>
      </header>
      <div className="public-booking-content">
        <PageHeading
          eyebrow="Guest and registered booking"
          title="Check availability"
          description="Select a category, station and date. Reservation times are café-local (Asia/Dhaka)."
        />
        {!hoursConfigured ? (
          <div className="empty-state" role="status">
            <h2>Bookings are not available yet</h2>
            <p>Business hours have not been configured. Please contact the café before making a reservation.</p>
          </div>
        ) : (
          <p className="public-hours-note">Café hours: {businessHours.opensAt}–{businessHours.closesAt} Asia/Dhaka</p>
        )}
        {error && <FeedbackMessage message={error} />}
        {success && <FeedbackMessage type="success" message={success} />}

        <section className="management-card" aria-labelledby="public-reservation-form-title">
          <h2 id="public-reservation-form-title">Reservation details</h2>
          <form className="management-form" onSubmit={createHold}>
            <div className="management-form-grid">
              <label className="form-field" htmlFor="public-category">
                <span className="form-label">Station category</span>
                <select
                  className="input"
                  id="public-category"
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    setAvailability(null);
                  }}
                  required
                >
                  <option value="">Select category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name} · {formatMoney(category.baseHourlyRate)}/hr
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field" htmlFor="public-station">
                <span className="form-label">Station</span>
                <select
                  className="input"
                  id="public-station"
                  value={stationId}
                  onChange={(event) => {
                    setStationId(event.target.value);
                    setAvailability(null);
                  }}
                  required
                >
                  <option value="">Select a station</option>
                  {stations.map((station) => (
                    <option key={station.id} value={station.id}>
                      {station.stationNumber} · {formatMoney(station.hourlyRate)}/hr · {station.status}
                    </option>
                  ))}
                </select>
              </label>
              <FormField
                id="public-booking-start"
                label="Date and start time (Asia/Dhaka)"
                type="datetime-local"
                value={startInput}
                onChange={(event) => updateTime(event.target.value)}
                required
              />
              <label className="form-field" htmlFor="public-booking-duration">
                <span className="form-label">Duration</span>
                <select
                  className="input"
                  id="public-booking-duration"
                  value={duration}
                  onChange={(event) => {
                    setDuration(Number(event.target.value));
                    setAvailability(null);
                  }}
                >
                  {durationOptions.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes / 60 >= 1
                        ? `${Math.floor(minutes / 60)}${minutes % 60 ? ' hr 30 min' : ' hr'}`
                        : '30 minutes'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {selectedCategory && (
              <div className="public-selected-category">
                <CategoryImage category={selectedCategory} compact />
                <div>
                  <strong>{selectedCategory.name}</strong>
                  <p>{selectedCategory.description || 'Station category'}</p>
                </div>
              </div>
            )}
            {selectedStation && <p className="muted-copy">Selected station: {selectedStation.stationNumber} · {formatMoney(selectedStation.hourlyRate)} per hour</p>}
            <p className="muted-copy">Scheduled end: {endInput ? `${endInput.replace('T', ' ')} Asia/Dhaka` : 'Select a start time.'}</p>
            <div className="management-form__actions">
              <Button type="button" className="button--secondary" onClick={checkAvailability} disabled={busy || !hoursConfigured}>
                {busy ? 'Checking…' : 'Check availability'}
              </Button>
            </div>
            {availability?.available && (
              <p className="inline-result" role="status">This station is available for the selected time. Availability is rechecked when you create the hold.</p>
            )}
            {availability && !availability.available && <FeedbackMessage message="This station is not available for that time." />}
            <fieldset className="booking-choice">
              <legend>How would you like to book?</legend>
              <label>
                <input
                  type="radio"
                  name="booking-mode"
                  value="account"
                  checked={bookingMode === 'account'}
                  onChange={() => setBookingMode('account')}
                  disabled={!canBookWithAccount}
                />
                Use my customer account
              </label>
              {!canBookWithAccount && (
                <p className="muted-copy">Already registered? <Link to="/login">Sign in first</Link>, then reserve from your customer workspace.</p>
              )}
              <label>
                <input
                  type="radio"
                  name="booking-mode"
                  value="guest"
                  checked={bookingMode === 'guest'}
                  onChange={() => setBookingMode('guest')}
                />
                Continue as a guest
              </label>
            </fieldset>
            {bookingMode === 'guest' && (
              <div className="management-form-grid">
                <FormField id="guest-booking-name" label="Guest name" value={guestName} onChange={(event) => setGuestName(event.target.value)} maxLength={100} required />
                <FormField id="guest-booking-contact" label="Contact number" type="tel" value={guestContact} onChange={(event) => setGuestContact(event.target.value)} maxLength={24} required />
              </div>
            )}
            <div className="management-form__actions">
              <Button type="submit" disabled={busy || restoringCustomerHold || !hoursConfigured || !availability?.available || Boolean(hold)}>
                {busy ? 'Creating hold…' : 'Create 10-minute hold'}
              </Button>
            </div>
          </form>
        </section>

        {hold && (
          <section className="management-card" aria-labelledby="public-hold-title">
            <div className="management-card__heading">
              <div>
                <h2 id="public-hold-title">Booking reference</h2>
                <p>{hold.reservationId ? `Reservation reference: ${hold.reservationId}` : `Hold reference: ${hold.id}`}</p>
              </div>
              <Button className="button--secondary button--small" type="button" onClick={refreshHold} disabled={busy}>Refresh status</Button>
            </div>
            <dl className="profile-details payment-detail-grid">
              <div><dt>Status</dt><dd><StatusPill status={hold.status} /></dd></div>
              <div><dt>Scheduled time</dt><dd>{formatDateTime(hold.startAt)} – {formatDateTime(hold.endAt)}</dd></div>
              <div><dt>Estimated cost</dt><dd>{formatMoney(hold.estimatedCost)}</dd></div>
              <div><dt>Advance due (30%)</dt><dd>{formatMoney(hold.advanceAmount)}</dd></div>
              <div><dt>Payment deadline</dt><dd>{formatDateTime(hold.expiresAt)}</dd></div>
            </dl>
            {hold.reservationId && (
              <FeedbackMessage type="success" message={`Reservation confirmed. Keep this reference: ${hold.reservationId}.`} />
            )}
            {hold.payments?.map((payment) => (
              <p className="muted-copy" key={payment.id}>
                {payment.method} reference submitted · <StatusPill status={payment.verificationStatus} />
              </p>
            ))}
            {activeHold && (
              <form className="management-form hold-payment-form" onSubmit={submitPayment}>
                <h3>Submit advance-payment reference</h3>
                <p>{hold.paymentInstructions || 'Use BKASH, NAGAD, CARD, or BANK_TRANSFER. Staff verification is required.'}</p>
                <div className="management-form-grid">
                  <label className="form-field" htmlFor="public-payment-method">
                    <span className="form-label">Payment method</span>
                    <select className="input" id="public-payment-method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                      {onlineMethods.map((method) => <option value={method} key={method}>{method.replaceAll('_', ' ')}</option>)}
                    </select>
                  </label>
                  <FormField id="public-payment-reference" label="Transaction reference" value={reference} onChange={(event) => setReference(event.target.value)} maxLength={160} required />
                </div>
                <Button type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit payment reference'}</Button>
              </form>
            )}
            {!activeHold && !hold.reservationId && (
              <p className="muted-copy">This hold has expired or is no longer active. Any payment submitted late requires manual staff review.</p>
            )}
            <Button
              className="button--secondary"
              type="button"
              onClick={startAnotherBooking}
              disabled={busy}
            >
              Book another reservation
            </Button>
            {guestBooking && (
              <p className="muted-copy">
                This booking reference remains saved in this browser session; starting another booking does not cancel its hold.
              </p>
            )}
          </section>
        )}
        {savedGuestHolds.length > 1 && (
          <section className="management-card" aria-labelledby="guest-booking-history-title">
            <h2 id="guest-booking-history-title">Your saved guest booking references</h2>
            <p className="muted-copy">These references stay in this browser session and are private to this browser.</p>
            <div className="record-list">
              {savedGuestHolds.map(({ booking, hold: savedHold }) => (
                <article className="record-list__item" key={booking.holdId}>
                  <div>
                    <strong>{savedHold?.reservationId
                      ? `Reservation ${savedHold.reservationId}`
                      : `Hold ${booking.holdId}`}</strong>
                    <p>{savedHold
                      ? `${formatDateTime(savedHold.startAt)} · ${savedHold.status}`
                      : `Booking status could not be loaded${savedGuestHolds.find((item) => item.booking.holdId === booking.holdId)?.error
                        ? `: ${savedGuestHolds.find((item) => item.booking.holdId === booking.holdId).error}`
                        : '.'}`}</p>
                  </div>
                  <Button
                    className="button--secondary button--small"
                    type="button"
                    onClick={() => {
                      setGuestBooking(booking);
                      setHold(savedHold);
                      setError('');
                      setSuccess('');
                    }}
                    disabled={!savedHold}
                  >
                    View booking
                  </Button>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
