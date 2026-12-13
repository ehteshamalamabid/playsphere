import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Button from '../../components/Button.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import FeedbackMessage from '../../components/FeedbackMessage.jsx';
import FormField from '../../components/FormField.jsx';
import LoadingState from '../../components/LoadingState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import CustomerSearch from '../../components/CustomerSearch.jsx';
import PaymentDetailsPanel from '../../components/payment/PaymentDetailsPanel.jsx';
import PaymentRecordList from '../../components/payment/PaymentRecordList.jsx';
import { applyLatePayment, expireReservationHolds, getPayment, getPaymentOutstanding, getPayments, getPendingPayments, getRefunds, lookupCustomerPayments, processRefund, recordManualPayment, verifyHoldPayment, verifyPayment } from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';

const paymentMethods = ['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'];

function isPositiveMoney(value) {
  return /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value) && Number(value) > 0;
}

function getTarget(payment) {
  if (payment.sessionId) return `Session ${payment.sessionId}`;
  if (payment.reservationId) return `Reservation ${payment.reservationId}`;
  return payment.holdId ? `Hold ${payment.holdId}` : 'Payment';
}

export default function PaymentsPage() {
  const [searchParams] = useSearchParams();
  const fixedSessionId = searchParams.get('sessionId') || '';
  const [payments, setPayments] = useState(null);
  const [pendingPayments, setPendingPayments] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [selectedDetails, setSelectedDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [statusFilter, setStatusFilter] = useState('');
  const [verificationNotes, setVerificationNotes] = useState({});
  const [refundDraft, setRefundDraft] = useState(null);
  const [refundRequestKey, setRefundRequestKey] = useState('');
  const [manualForm, setManualForm] = useState({
    targetType: searchParams.get('sessionId') ? 'session' : 'reservation',
    targetId: searchParams.get('sessionId') || searchParams.get('reservationId') || '',
    amount: '',
    method: 'CASH',
    reference: '',
  });
  const [outstanding, setOutstanding] = useState(null);
  const [outstandingError, setOutstandingError] = useState('');
  const [outstandingLoading, setOutstandingLoading] = useState(false);
  const [manualRequestKey, setManualRequestKey] = useState(
    () => globalThis.crypto?.randomUUID?.() || '',
  );
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [lookupRecords, setLookupRecords] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const paymentLookupRequest = useRef(0);
  const paymentLookupInFlight = useRef(false);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const rotateManualRequestKey = () => {
    setManualRequestKey(globalThis.crypto?.randomUUID?.() || '');
  };

  useEffect(() => {
    let active = true;
    setPayments(null);
    setLoadError('');
    Promise.all([getPayments(), getPendingPayments(), getRefunds()])
      .then(([paymentList, pendingList, refundList]) => {
        if (!active) return;
        setPayments(paymentList);
        setPendingPayments(pendingList);
        setRefunds(refundList);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    if (!fixedSessionId) return undefined;
    let active = true;
    setOutstanding(null);
    setOutstandingError('');
    setOutstandingLoading(true);
    setManualForm((current) => ({
      ...current,
      targetType: 'session',
      targetId: fixedSessionId,
    }));
    getPaymentOutstanding({ sessionId: fixedSessionId })
      .then((result) => {
        if (!result || typeof result.outstanding !== 'string') {
          throw new Error('The API returned an invalid session balance.');
        }
        if (!active) return;
        setOutstanding(result);
        setManualForm((current) => ({
          ...current,
          amount: current.amount || result.outstanding,
        }));
      })
      .catch((error) => {
        if (active) setOutstandingError(getApiErrorMessage(error));
      })
      .finally(() => {
        if (active) setOutstandingLoading(false);
      });
    return () => { active = false; };
  }, [fixedSessionId, reloadKey]);

  const visiblePayments = useMemo(() => (
    (payments || []).filter((payment) => (
      !statusFilter ||
      payment.status === statusFilter ||
      payment.verificationStatus === statusFilter
    ))
  ), [payments, statusFilter]);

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

  async function handleVerification(payment, approved) {
    const label = approved ? 'verify this payment' : 'reject this payment';
    if (!window.confirm(`Are you sure you want to ${label}?`)) return;
    setBusyAction(`${payment.id}:verification`);
    setFeedback({ type: '', message: '' });
    try {
      if (payment.verificationStatus === 'LATE_MANUAL_HANDLING') {
        throw new Error('Late payments cannot be verified directly. Review customer consent or issue a refund.');
      }
      if (payment.holdId && !payment.reservationId && !payment.sessionId) {
        await verifyHoldPayment(
          payment.holdId,
          payment.id,
          approved,
          verificationNotes[payment.id] || '',
        );
      } else {
        await verifyPayment(
          payment.id,
          approved,
          verificationNotes[payment.id] || '',
        );
      }
      setFeedback({ type: 'success', message: approved ? 'Payment verified.' : 'Payment proof rejected.' });
      window.dispatchEvent(new Event('playsphere:payments-updated'));
      setSelectedPayment(null);
      reload();
    } catch (error) {
      setFeedback({ type: 'error', message: getApiErrorMessage(error) });
    } finally {
      setBusyAction('');
    }
  }

  async function handleManualPayment(event) {
    event.preventDefault();
    setFeedback({ type: '', message: '' });
    if (!fixedSessionId && !selectedRecord) {
      setFeedback({ type: 'error', message: 'Search for a customer or guest and select a payment record.' });
      return;
    }
    if (!manualRequestKey) {
      setFeedback({ type: 'error', message: 'This browser cannot create a secure payment request key.' });
      return;
    }
    if (!isPositiveMoney(manualForm.amount)) {
      setFeedback({ type: 'error', message: 'Enter a positive amount with up to 2 decimal places.' });
      return;
    }
    setBusyAction('manual-payment');
    try {
      await recordManualPayment({
        [fixedSessionId || manualForm.targetType === 'session' ? 'sessionId' : 'reservationId']:
          fixedSessionId || manualForm.targetId.trim(),
        amount: manualForm.amount,
        method: manualForm.method,
        requestKey: manualRequestKey,
        ...(manualForm.reference.trim() ? { reference: manualForm.reference.trim() } : {}),
      });
      setFeedback({ type: 'success', message: 'Manual payment recorded.' });
      setManualForm((current) => ({ ...current, amount: '', reference: '' }));
      setManualRequestKey(globalThis.crypto?.randomUUID?.() || '');
      setOutstanding(null);
      setSelectedRecord(null);
      if (!fixedSessionId && selectedCustomer) {
        await handleCustomerSelect(selectedCustomer);
      }
      reload();
    } catch (error) {
      setFeedback({ type: 'error', message: getApiErrorMessage(error) });
    } finally {
      setBusyAction('');
    }
  }

  async function handleCustomerSelect(customer) {
    if (customer && paymentLookupInFlight.current) return;
    const requestId = ++paymentLookupRequest.current;
    setSelectedCustomer(customer);
    setLookupRecords(null);
    setLookupError('');
    setSelectedRecord(null);
    setOutstanding(null);
    setManualForm((current) => ({ ...current, targetId: '', amount: '' }));
    rotateManualRequestKey();
    if (!customer) {
      setLookupLoading(paymentLookupInFlight.current);
      return;
    }
    paymentLookupInFlight.current = true;
    setLookupLoading(true);
    try {
      const identity = customer.type === 'registered'
        ? { type: 'registered', customerId: customer.id }
        : {
            type: 'guest',
            guestName: customer.name,
            ...(customer.contactNumber
              ? { guestContact: customer.contactNumber }
              : {}),
            reservationIds: customer.reservationIds,
            holdIds: customer.holdIds,
            sessionIds: customer.sessionIds,
          };
      const records = await lookupCustomerPayments(identity);
      if (requestId === paymentLookupRequest.current) setLookupRecords(records);
    } catch (error) {
      if (requestId === paymentLookupRequest.current) {
        setLookupError(getApiErrorMessage(error));
      }
    } finally {
      paymentLookupInFlight.current = false;
      setLookupLoading(false);
    }
  }

  function selectPaymentRecord(record) {
    if (record.type === 'hold' || record.pendingVerification) return;
    setSelectedRecord(record);
    rotateManualRequestKey();
    setManualForm((current) => ({
      ...current,
      targetType: record.type,
      targetId: record.targetId,
      amount: record.outstanding,
    }));
    setOutstanding({
      totalRequired: record.totalAmount,
      amountPaid: record.alreadyPaid,
      outstanding: record.outstanding,
      paymentStatus: record.paymentStatus,
    });
    setOutstandingError('');
  }

  function beginRefund(payment) {
    setRefundDraft({ paymentId: payment.id, amount: '', method: payment.method, reason: '', reference: '' });
    if (!globalThis.crypto?.randomUUID) {
      setFeedback({ type: 'error', message: 'This browser cannot create a secure refund request key.' });
      setRefundDraft(null);
      return;
    }
    setRefundRequestKey(globalThis.crypto.randomUUID());
  }

  async function handleRefund(event) {
    event.preventDefault();
    if (!refundDraft || !isPositiveMoney(refundDraft.amount) || !refundDraft.reason.trim()) {
      setFeedback({ type: 'error', message: 'Enter a positive refund amount and a reason.' });
      return;
    }
    if (!window.confirm('Submit this refund? The backend processes refunds immediately.')) return;
    setBusyAction(`${refundDraft.paymentId}:refund`);
    setFeedback({ type: '', message: '' });
    try {
      await processRefund(refundDraft.paymentId, {
        amount: refundDraft.amount,
        method: refundDraft.method,
        reason: refundDraft.reason.trim(),
        ...(refundDraft.reference.trim() ? { reference: refundDraft.reference.trim() } : {}),
        requestKey: refundRequestKey,
      });
      setRefundDraft(null);
      setFeedback({ type: 'success', message: 'Refund processed.' });
      window.dispatchEvent(new Event('playsphere:payments-updated'));
      try {
        setSelectedDetails(await getPayment(refundDraft.paymentId));
        setDetailsError('');
      } catch (error) {
        setDetailsError(`Refund processed, but the updated payment details could not be loaded: ${getApiErrorMessage(error)}`);
      }
      reload();
    } catch (error) {
      setFeedback({ type: 'error', message: getApiErrorMessage(error) });
    } finally {
      setBusyAction('');
    }
  }

  async function handleApplyLatePayment(payment, reservationId) {
    if (!window.confirm(`Apply this payment to confirmed reservation ${reservationId}?`)) return;
    setBusyAction(`${payment.id}:late-application`);
    setFeedback({ type: '', message: '' });
    try {
      await applyLatePayment(payment.id, reservationId);
      setFeedback({ type: 'success', message: 'Late payment applied to the confirmed reservation.' });
      window.dispatchEvent(new Event('playsphere:payments-updated'));
      setSelectedPayment(null);
      reload();
    } catch (error) {
      setFeedback({ type: 'error', message: getApiErrorMessage(error) });
    } finally {
      setBusyAction('');
    }
  }

  async function handleExpireHolds() {
    if (!window.confirm('Process expired reservation holds? This can change hold and payment states.')) return;
    setBusyAction('expire-holds');
    setFeedback({ type: '', message: '' });
    try {
      const result = await expireReservationHolds();
      const count = Number(result.expiredCount ?? result.expired ?? 0);
      setFeedback({
        type: 'success',
        message: Number.isFinite(count)
          ? `Expired-hold processing completed (${count} processed).`
          : 'Expired-hold processing completed.',
      });
      window.dispatchEvent(new Event('playsphere:payments-updated'));
      reload();
    } catch (error) {
      setFeedback({ type: 'error', message: getApiErrorMessage(error) });
    } finally {
      setBusyAction('');
    }
  }

  if (!payments && loadError) {
    return (
      <ErrorState
        inline
        title="Payment information is unavailable"
        message={loadError}
        actionLabel="Try again"
        onAction={reload}
      />
    );
  }
  if (!payments) return <LoadingState inline label="Loading payment operations" />;

  const pendingForReview = pendingPayments.filter(
    (payment) => payment.verificationStatus === 'PENDING',
  );
  const latePayments = pendingPayments.filter(
    (payment) => payment.verificationStatus === 'LATE_MANUAL_HANDLING',
  );

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Finance"
        title="Payments"
        description="Review payment proofs, record completed-session payments, and manage refunds."
        actions={(
          <>
            <Button
              type="button"
              className="button--secondary"
              disabled={Boolean(busyAction)}
              onClick={reload}
            >
              Refresh
            </Button>
            <Button
              type="button"
              className="button--secondary"
              disabled={Boolean(busyAction)}
              onClick={handleExpireHolds}
            >
              Process expired holds
            </Button>
          </>
        )}
      />
      <FeedbackMessage message={feedback.message} type={feedback.type} />

      <section className="management-card" aria-labelledby="payment-entry-heading">
        <div className="management-card__heading">
          <div>
            <h2 id="payment-entry-heading">Record a manual payment</h2>
            <p>{fixedSessionId
              ? 'Payment collection is linked to the session you just completed.'
              : 'Search by registered customer email/contact or guest name/contact, then select the correct reservation or session.'}</p>
          </div>
        </div>
        {!fixedSessionId && (
          <>
            <CustomerSearch
              mode="all"
              allowInactive
              selectionDisabled={lookupLoading}
              onSelect={handleCustomerSelect}
              selectedId={selectedCustomer?.id || ''}
            />
            {lookupLoading && <p className="muted-copy" role="status">Loading this customer’s payment records…</p>}
            {lookupError && <FeedbackMessage message={lookupError} />}
            {lookupRecords && (
              <div className="customer-payment-records" aria-label="Customer payment records">
                {lookupRecords.length === 0 ? (
                  <p className="empty-state empty-state--compact" role="status">No outstanding balances or payment references awaiting verification.</p>
                ) : lookupRecords.map((record) => (
                  <article className="session-card" key={`${record.type}:${record.targetId}`}>
                    <div className="session-card__heading">
                      <div>
                        <h3>{selectedCustomer?.name || record.customerName || 'Guest'}</h3>
                        <p>{record.station} · {record.category} · {formatDateTime(record.startAt)}{record.endAt ? ` – ${formatDateTime(record.endAt)}` : ''}</p>
                      </div>
                      <StatusPill status={record.paymentStatus} />
                    </div>
                    <dl className="session-details">
                      <div><dt>Record</dt><dd>{record.type === 'hold' ? 'Reservation hold' : record.type === 'session' ? `Gaming session · ${record.sessionStatus}` : `Reservation · ${record.reservationStatus}`}</dd></div>
                      <div><dt>Total amount</dt><dd>{formatMoney(record.totalAmount)}</dd></div>
                      <div><dt>Already paid</dt><dd>{formatMoney(record.alreadyPaid)}</dd></div>
                      <div><dt>Outstanding balance</dt><dd>{formatMoney(record.outstanding)}</dd></div>
                      <div><dt>Verification</dt><dd>{record.pendingVerification ? 'Awaiting staff verification' : 'No pending verification'}</dd></div>
                    </dl>
                    {record.pendingPayments?.map((payment) => (
                      <p className="muted-copy" key={payment.id}>
                        {payment.method} · {payment.amount} BDT · {payment.reference || 'No reference'} · {payment.verificationStatus.replaceAll('_', ' ')}
                      </p>
                    ))}
                    <Button
                      type="button"
                      className="button--secondary button--small"
                      disabled={record.type === 'hold' || record.pendingVerification || record.outstanding === '0.00'}
                      onClick={() => selectPaymentRecord(record)}
                    >
                      {record.type === 'hold'
                        ? 'Await verification'
                        : record.pendingVerification
                          ? 'Pending verification'
                          : selectedRecord?.targetId === record.targetId
                            ? 'Selected'
                            : 'Select payment record'}
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
        <form className="management-form" onSubmit={handleManualPayment}>
          <div className="management-form-grid">
            {fixedSessionId ? (
              <p className="inline-result" role="status">Completed session selected for payment collection.</p>
            ) : (
              <p className="inline-result" role="status">
                {selectedRecord
                  ? `${selectedCustomer?.name || selectedRecord.customerName || 'Guest'} · ${selectedRecord.station} · ${selectedRecord.category}`
                  : 'Select a payment record above. No record ID entry is required.'}
              </p>
            )}
            <FormField
              id="manual-amount"
              label="Amount (BDT)"
              type="number"
              min="0.01"
              step="0.01"
              value={manualForm.amount}
              onChange={(event) => {
                setManualForm((current) => ({ ...current, amount: event.target.value }));
                rotateManualRequestKey();
              }}
            />
            <label className="form-field" htmlFor="manual-method">
              <span className="form-label">Method</span>
              <select
                className="input"
                id="manual-method"
                value={manualForm.method}
                onChange={(event) => {
                  setManualForm((current) => ({ ...current, method: event.target.value }));
                  rotateManualRequestKey();
                }}
              >
                {paymentMethods.map((method) => <option key={method} value={method}>{method.replaceAll('_', ' ')}</option>)}
              </select>
            </label>
            <FormField
              id="manual-reference"
              label="Reference (optional)"
              maxLength={160}
              value={manualForm.reference}
              onChange={(event) => {
                setManualForm((current) => ({ ...current, reference: event.target.value }));
                rotateManualRequestKey();
              }}
            />
          </div>
          <div className="management-form__actions">
            <Button
              type="submit"
              disabled={Boolean(busyAction) ||
                (!fixedSessionId && (!selectedRecord || selectedRecord.pendingVerification)) ||
                outstanding?.outstanding === '0.00'}
            >
              {busyAction === 'manual-payment' ? 'Recording…' : 'Record payment'}
            </Button>
          </div>
          {outstandingLoading && <p className="muted-copy" role="status">Loading session billing and balance…</p>}
          {outstanding && (
            <>
              <div className="session-billing-summary" aria-label="Session billing summary">
                <p>Total charge: <strong>{formatMoney(outstanding.totalRequired)}</strong></p>
                <p>Already paid: <strong>{formatMoney(outstanding.amountPaid)}</strong></p>
                <p>Remaining balance: <strong>{formatMoney(outstanding.outstanding)}</strong></p>
                {outstanding.outstanding === '0.00' && (
                  <p className="inline-result" role="status">This session is fully paid.</p>
                )}
              </div>
              {outstanding.billing && <BillingBreakdown billing={outstanding.billing} />}
            </>
          )}
          {outstandingError && <p className="field-error" role="alert">{outstandingError}</p>}
        </form>
      </section>

      <section className="management-card" aria-labelledby="payment-review-heading">
        <div className="management-card__heading">
          <div>
            <h2 id="payment-review-heading">Payment verification</h2>
            <p>Late submissions require customer consent before application, or can be refunded.</p>
          </div>
          <span className="section-count">{pendingForReview.length} pending · {latePayments.length} late</span>
        </div>
        {pendingPayments.length === 0 ? (
          <div className="empty-state empty-state--compact">
            <h3>No payments need review</h3>
            <p>Submitted payment proofs will appear here.</p>
          </div>
        ) : (
          <div className="payment-review-list">
            {pendingPayments.map((payment) => (
              <article className="payment-review-item" key={payment.id}>
                <div className="payment-review-item__summary">
                  <strong>{getTarget(payment)}</strong>
                  <span>{payment.amount} BDT · {payment.method} · {payment.reference || 'No reference'}</span>
                  <StatusPillForPayment status={payment.verificationStatus} />
                </div>
                <div className="payment-review-item__actions">
                  <label className="sr-only" htmlFor={`payment-note-${payment.id}`}>Verification note</label>
                  <input
                    className="input"
                    id={`payment-note-${payment.id}`}
                    maxLength={500}
                    placeholder="Optional verification note"
                    value={verificationNotes[payment.id] || ''}
                    onChange={(event) => setVerificationNotes((current) => ({
                      ...current,
                      [payment.id]: event.target.value,
                    }))}
                  />
                  <Button
                    type="button"
                    className="button--secondary button--small"
                    onClick={() => handleVerification(payment, false)}
                    disabled={Boolean(busyAction) || payment.verificationStatus !== 'PENDING'}
                  >
                    Reject proof
                  </Button>
                  <Button
                    type="button"
                    className="button--small"
                    onClick={() => handleVerification(payment, true)}
                    disabled={Boolean(busyAction) || payment.verificationStatus !== 'PENDING'}
                  >
                    Verify
                  </Button>
                  <Button
                    type="button"
                    className="button--secondary button--small"
                    onClick={() => showDetails(payment)}
                    disabled={Boolean(busyAction)}
                  >
                    Details
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="management-card" aria-labelledby="payments-list-heading">
        <div className="management-card__heading management-card__heading--tools">
          <div>
            <h2 id="payments-list-heading">All payment records</h2>
            <p>{payments.length} payments · {refunds.length} refunds recorded</p>
          </div>
          <label className="form-field payment-filter" htmlFor="payment-status-filter">
            <span className="form-label">Filter by status</span>
            <select
              className="input"
              id="payment-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">All statuses</option>
              {[...new Set(payments.flatMap((payment) => [payment.status, payment.verificationStatus]))]
                .filter(Boolean)
                .map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
            </select>
          </label>
        </div>
        <PaymentRecordList payments={visiblePayments} onDetails={showDetails} />
      </section>

      {selectedPayment && (
        <section className="payment-detail-region" aria-live="polite">
          {detailsLoading && <LoadingState inline label="Loading payment details" />}
          {detailsError && (
            <>
              <FeedbackMessage message={detailsError} />
              <Button
                type="button"
                className="button--secondary"
                onClick={() => setSelectedPayment(null)}
              >
                Close details
              </Button>
            </>
          )}
          <PaymentDetailsPanel
            payment={selectedDetails}
            onClose={() => {
              setSelectedPayment(null);
              setSelectedDetails(null);
              setRefundDraft(null);
            }}
          >
            {selectedDetails && (
              <div className="payment-detail-actions">
                {selectedDetails.verificationStatus === 'LATE_MANUAL_HANDLING' && (
                  <section className="payment-detail-section">
                    <h3>Customer-consented late payment</h3>
                    {(selectedDetails.actions || [])
                      .filter((action) => action.action === 'TRANSFER_CONSENTED' && action.reservationId)
                      .map((action) => (
                        <div className="late-consent-action" key={action.id}>
                          <span>Consent recorded for reservation {action.reservationId}</span>
                          <Button
                            type="button"
                            onClick={() => handleApplyLatePayment(selectedDetails, action.reservationId)}
                            disabled={Boolean(busyAction)}
                          >
                            Apply payment
                          </Button>
                        </div>
                      ))}
                    <p className="muted-copy">Only customer-consented confirmed reservations may receive this payment.</p>
                  </section>
                )}
                {!refundDraft && (
                  <Button
                    type="button"
                    className="button--secondary"
                    onClick={() => beginRefund(selectedDetails)}
                    disabled={Boolean(busyAction) || !['VERIFIED', 'LATE_MANUAL_HANDLING'].includes(selectedDetails.verificationStatus)}
                  >
                    Start refund
                  </Button>
                )}
                {refundDraft?.paymentId === selectedDetails.id && (
                  <form className="management-form refund-form" onSubmit={handleRefund}>
                    <h3>Process refund</h3>
                    <p className="muted-copy">The backend checks refundable balance and processes this refund immediately.</p>
                    <div className="management-form-grid management-form-grid--compact">
                      <FormField
                        id="refund-amount"
                        label="Amount (BDT)"
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={refundDraft.amount}
                        onChange={(event) => setRefundDraft((current) => ({ ...current, amount: event.target.value }))}
                      />
                      <label className="form-field" htmlFor="refund-method">
                        <span className="form-label">Method</span>
                        <select
                          className="input"
                          id="refund-method"
                          value={refundDraft.method}
                          onChange={(event) => setRefundDraft((current) => ({ ...current, method: event.target.value }))}
                        >
                          {paymentMethods.map((method) => <option key={method} value={method}>{method.replaceAll('_', ' ')}</option>)}
                        </select>
                      </label>
                      <FormField
                        id="refund-reference"
                        label="Reference (optional)"
                        maxLength={160}
                        value={refundDraft.reference}
                        onChange={(event) => setRefundDraft((current) => ({ ...current, reference: event.target.value }))}
                      />
                      <FormField
                        id="refund-reason"
                        label="Reason"
                        maxLength={500}
                        value={refundDraft.reason}
                        onChange={(event) => setRefundDraft((current) => ({ ...current, reason: event.target.value }))}
                      />
                    </div>
                    <div className="management-form__actions">
                      <Button type="submit" disabled={Boolean(busyAction)}>
                        {busyAction.endsWith(':refund') ? 'Processing…' : 'Submit refund'}
                      </Button>
                      <Button
                        type="button"
                        className="button--secondary"
                        onClick={() => setRefundDraft(null)}
                        disabled={Boolean(busyAction)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </PaymentDetailsPanel>
        </section>
      )}
    </div>
  );
}

function BillingBreakdown({ billing }) {
  if (billing.policy === 'HISTORICAL') {
    return (
      <section className="session-billing-breakdown" aria-label="Historical session billing">
        <h3>Historical billing record</h3>
        <p>This completed session retains its previously saved charge.</p>
        <p>Applied hourly rate: <strong>{formatMoney(billing.appliedHourlyRate)}</strong></p>
        <p>Final saved charge: <strong>{formatMoney(billing.finalAmount)}</strong></p>
      </section>
    );
  }
  const chargeBasis = billing.chargeBasis === 'ESTIMATED' ? 'estimated end time' : 'actual/current end time';
  return (
    <section className="session-billing-breakdown" aria-label="Session billing breakdown">
      <h3>30-minute billing breakdown</h3>
      <p>Applied hourly rate: <strong>{formatMoney(billing.appliedHourlyRate)}</strong></p>
      <p>Session start: <strong>{formatDateTime(billing.startAt)}</strong></p>
      <p>Actual/current end: <strong>{formatDateTime(billing.actualEndAt)}</strong></p>
      {billing.estimatedEndAt && (
        <p>Estimated end: <strong>{formatDateTime(billing.estimatedEndAt)}</strong></p>
      )}
      <p>Actual-time blocks: <strong>{billing.actualBlocks ?? 0}</strong></p>
      {billing.estimatedBlocks !== null && billing.estimatedBlocks !== undefined && (
        <p>Estimated-time blocks: <strong>{billing.estimatedBlocks}</strong></p>
      )}
      <p>Billable blocks: <strong>{billing.billableBlocks ?? 0}</strong> · determined by {chargeBasis}</p>
      <p>Calculated before rounding: <strong>{formatMoney(billing.calculatedCharge)}</strong></p>
      <p>Final rounded charge: <strong>{formatMoney(billing.finalAmount)}</strong></p>
    </section>
  );
}

function StatusPillForPayment({ status }) {
  return <span className={`status-pill status-pill--${String(status || '').toLowerCase().replaceAll('_', '-')}`}>{String(status || 'UNKNOWN').replaceAll('_', ' ')}</span>;
}
