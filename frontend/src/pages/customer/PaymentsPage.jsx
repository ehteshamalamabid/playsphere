import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/Button.jsx';
import FeedbackMessage from '../../components/FeedbackMessage.jsx';
import LoadingState from '../../components/LoadingState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import PaymentDetailsPanel from '../../components/payment/PaymentDetailsPanel.jsx';
import PaymentRecordList from '../../components/payment/PaymentRecordList.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import {
  consentLatePayment,
  getPayment,
  getPaymentOutstanding,
  getPayments,
  getReservations,
} from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';
import {
  filterCustomerPayments,
  getCustomerPaymentsState,
  isValidCustomerReservationList,
} from '../../utils/customerPayments.js';

export default function PaymentsPage() {
  const [payments, setPayments] = useState(null);
  const [reservations, setReservations] = useState(null);
  const [paymentError, setPaymentError] = useState('');
  const [reservationError, setReservationError] = useState('');
  const [reservationPaymentStatuses, setReservationPaymentStatuses] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [selectedDetails, setSelectedDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [filter, setFilter] = useState('');
  const [lateReservationIds, setLateReservationIds] = useState({});

  useEffect(() => {
    let active = true;
    setPayments(null);
    setReservations(null);
    setPaymentError('');
    setReservationError('');
    setReservationPaymentStatuses({});
    getPayments()
      .then((paymentList) => {
        if (!active) return;
        if (!Array.isArray(paymentList)) {
          setPayments([]);
          setPaymentError('The payment service returned an invalid response.');
          return;
        }
        setPayments(paymentList);
      })
      .catch((error) => {
        if (active) setPaymentError(getApiErrorMessage(error));
      });
    getReservations()
      .then(async (reservationList) => {
        if (!active) return;
        if (!isValidCustomerReservationList(reservationList)) {
          setReservations([]);
          setReservationError('The reservation service returned an invalid response.');
          return;
        }
        setReservations(reservationList);
        const statusEntries = await Promise.all(reservationList.map(async (reservation) => {
          try {
            const status = await getPaymentOutstanding({ reservationId: reservation.id });
            return [reservation.id, { status, error: '' }];
          } catch (error) {
            return [reservation.id, { status: null, error: getApiErrorMessage(error) }];
          }
        }));
        if (active) setReservationPaymentStatuses(Object.fromEntries(statusEntries));
      })
      .catch((error) => {
        if (active) setReservationError(getApiErrorMessage(error));
      });
    return () => { active = false; };
  }, [reloadKey]);

  const confirmedReservations = useMemo(
    () => (reservations || []).filter((reservation) => reservation.status === 'CONFIRMED'),
    [reservations],
  );
  const visiblePayments = useMemo(
    () => filterCustomerPayments(payments, filter),
    [payments, filter],
  );
  const pendingVerificationCount = useMemo(
    () => (Array.isArray(payments) ? payments : []).filter(
      (payment) => payment && ['PENDING', 'LATE_MANUAL_HANDLING'].includes(payment.verificationStatus),
    ).length,
    [payments],
  );
  const paymentState = getCustomerPaymentsState(payments, paymentError);

  async function showDetails(payment) {
    setSelectedPayment(payment);
    setSelectedDetails(null);
    setDetailsError('');
    setDetailsLoading(true);
    try {
      setSelectedDetails(await getPayment(payment.id));
    } catch (error) {
      setDetailsError(getApiErrorMessage(error));
    } finally {
      setDetailsLoading(false);
    }
  }

  async function handleConsent(payment) {
    const reservationId = lateReservationIds[payment.id];
    if (!reservationId) {
      setFeedback({ type: 'error', message: 'Select one of your confirmed reservations first.' });
      return;
    }
    if (!window.confirm(`Allow this late payment to be considered for reservation ${reservationId}? Staff must still apply it.`)) return;
    setBusyAction(payment.id);
    setFeedback({ type: '', message: '' });
    setDetailsError('');
    try {
      await consentLatePayment(payment.id, reservationId);
      setFeedback({
        type: 'success',
        message: 'Your consent has been recorded. Staff must apply the payment; consent does not confirm or change a reservation.',
      });
      try {
        setSelectedDetails(await getPayment(payment.id));
      } catch (error) {
        setDetailsError(`Consent was recorded, but updated payment details could not be loaded: ${getApiErrorMessage(error)}`);
      }
    } catch (error) {
      setFeedback({ type: 'error', message: getApiErrorMessage(error) });
    } finally {
      setBusyAction('');
    }
  }

  const hasConsent = selectedDetails?.actions?.some(
    (action) => action.action === 'TRANSFER_CONSENTED' &&
      action.actorId &&
      action.reservationId,
  );

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Account"
        title="My payments"
        description="Review your payment and refund history, including any follow-up required for a late payment."
        actions={(
          <Button
            className="button--secondary"
            type="button"
            disabled={!payments && !paymentError}
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Refresh
          </Button>
        )}
      />
      <FeedbackMessage message={feedback.message} type={feedback.type} />
      <section className="management-card reservation-payment-guidance" aria-labelledby="advance-payment-heading">
        <div>
          <h2 id="advance-payment-heading">Reservation advances</h2>
          <p>
            Create a reservation hold, review its expiry, and submit an advance-payment reference from Reservations.
            Staff verification is required; pending proof does not confirm a reservation.
          </p>
        </div>
        <Link className="button button--secondary" to="/customer/reservations">
          Open reservations
        </Link>
      </section>
      <section className="management-card" aria-labelledby="customer-payments-heading">
        <div className="management-card__heading management-card__heading--tools">
          <div>
            <h2 id="customer-payments-heading">Payment records</h2>
            <p>Payment details and history are scoped to your account.</p>
          </div>
          <label className="form-field payment-filter" htmlFor="customer-payment-filter">
            <span className="form-label">Filter by status</span>
            <select
              className="input"
              id="customer-payment-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="">All statuses</option>
              {[...new Set((Array.isArray(payments) ? payments : []).flatMap((payment) => (
                payment ? [payment.status, payment.verificationStatus] : []
              )))]
                .filter(Boolean)
                .map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
            </select>
          </label>
        </div>
        {paymentState === 'error' ? (
          <div className="management-state management-state--error" role="alert">
            <p>Payment history could not be loaded: {paymentError}</p>
            <Button
              className="button--secondary button--small"
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </Button>
          </div>
        ) : paymentState === 'loading' ? (
          <LoadingState inline label="Loading your payment history" />
        ) : (
          <PaymentRecordList
            payments={visiblePayments}
            onDetails={showDetails}
            emptyMessage="You have no matching payment records or pending proofs. Pending reservation holds and advance-payment submission are available from Reservations."
          />
        )}
        {payments && (
          <p className="muted-copy" role="status">
            {pendingVerificationCount === 0
              ? 'No payments are pending staff verification.'
              : `${pendingVerificationCount} payment${pendingVerificationCount === 1 ? ' is' : 's are'} pending staff verification.`}
          </p>
        )}
      </section>
      <section className="management-card" aria-labelledby="reservation-payment-status-heading">
        <div className="management-card__heading">
          <div>
            <h2 id="reservation-payment-status-heading">Reservation payment status</h2>
            <p>Balances and aggregate statuses are calculated by the payment service for your reservations.</p>
          </div>
        </div>
        {reservationError ? (
          <FeedbackMessage message={`Your reservation payment statuses could not be loaded: ${reservationError}`} />
        ) : reservations === null ? (
          <LoadingState inline label="Loading your reservation payment statuses" />
        ) : reservations.length === 0 ? (
          <div className="empty-state empty-state--compact">
            <h3>No reservation balances</h3>
            <p>Payment status will appear here after you make a reservation.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="management-table">
              <thead>
                <tr>
                  <th scope="col">Reservation</th>
                  <th scope="col">Booking status</th>
                  <th scope="col">Payment status</th>
                  <th scope="col">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((reservation) => {
                  const paymentStatus = reservationPaymentStatuses[reservation.id];
                  return (
                    <tr key={reservation.id}>
                      <td data-label="Reservation">
                        {reservation.station?.stationNumber || 'Station'} · {formatDateTime(reservation.startAt)}
                      </td>
                      <td data-label="Booking status"><StatusPill status={reservation.status} /></td>
                      <td data-label="Payment status">
                        {paymentStatus?.status?.paymentStatus
                          ? <StatusPill status={paymentStatus.status.paymentStatus} />
                          : paymentStatus?.error
                            ? <span className="table-secondary">Unavailable: {paymentStatus.error}</span>
                            : <span className="table-secondary">Loading…</span>}
                      </td>
                      <td data-label="Outstanding">
                        {paymentStatus?.status
                          ? formatMoney(paymentStatus.status.outstanding)
                          : paymentStatus?.error
                            ? 'Unavailable'
                            : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selectedPayment && (
        <section className="payment-detail-region" aria-live="polite">
          {detailsLoading && <LoadingState inline label="Loading your payment details" />}
          {detailsError && <FeedbackMessage message={detailsError} />}
          <PaymentDetailsPanel
            payment={selectedDetails}
            onClose={() => {
              setSelectedPayment(null);
              setSelectedDetails(null);
            }}
          >
            {selectedDetails?.hold && (
              <section className="payment-detail-section" aria-labelledby="payment-hold-status-title">
                <h3 id="payment-hold-status-title">Reservation hold</h3>
                <p>Hold status: <StatusPill status={selectedDetails.hold.status} /></p>
                <p>Payment deadline: {formatDateTime(selectedDetails.hold.expiresAt)}</p>
                {selectedDetails.hold.status === 'EXPIRED' && (
                  <p className="muted-copy">
                    This hold expired. A submitted advance may require staff review; check the verification status above.
                  </p>
                )}
                <Link className="button button--secondary button--small" to="/customer/reservations">
                  Open reservations
                </Link>
              </section>
            )}
            {selectedDetails?.verificationStatus === 'LATE_MANUAL_HANDLING' && (
              <section className="payment-detail-section late-payment-consent" aria-labelledby="late-payment-title">
                <h3 id="late-payment-title">Late payment options</h3>
                <p className="muted-copy">
                  A late payment cannot be applied automatically. You may consent to its review for one of your confirmed reservations. Staff must still apply it, and consent does not guarantee application.
                </p>
                {hasConsent ? (
                  <FeedbackMessage
                    type="success"
                    message="Consent is recorded. Contact café staff if the payment has not yet been reviewed."
                  />
                ) : confirmedReservations.length === 0 ? (
                  reservations === null && !reservationError ? (
                    <LoadingState inline label="Loading your confirmed reservations" />
                  ) : reservationError ? (
                    <FeedbackMessage message={`Confirmed reservations could not be loaded: ${reservationError}`} />
                  ) : (
                    <p className="muted-copy">No confirmed reservations are available for this consent request.</p>
                  )
                ) : (
                  <div className="late-consent-form">
                    <label className="form-field" htmlFor="late-reservation-select">
                      <span className="form-label">Confirmed reservation</span>
                      <select
                        className="input"
                        id="late-reservation-select"
                        value={lateReservationIds[selectedDetails.id] || ''}
                        onChange={(event) => setLateReservationIds((current) => ({
                          ...current,
                          [selectedDetails.id]: event.target.value,
                        }))}
                      >
                        <option value="">Choose a reservation</option>
                        {confirmedReservations.map((reservation) => (
                          <option key={reservation.id} value={reservation.id}>
                            {reservation.station?.stationNumber || 'Station'} · {formatDateTime(reservation.startAt)} · {reservation.id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      type="button"
                      onClick={() => handleConsent(selectedDetails)}
                      disabled={Boolean(busyAction)}
                    >
                      {busyAction === selectedDetails.id ? 'Submitting…' : 'Give consent'}
                    </Button>
                  </div>
                )}
              </section>
            )}
          </PaymentDetailsPanel>
        </section>
      )}
    </div>
  );
}
