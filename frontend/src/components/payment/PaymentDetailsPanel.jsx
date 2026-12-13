import Button from '../Button.jsx';
import PageHeading from '../PageHeading.jsx';
import StatusPill from '../StatusPill.jsx';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';

export default function PaymentDetailsPanel({ payment, onClose, children }) {
  if (!payment) return null;
  return (
    <section className="management-card payment-details" aria-labelledby="payment-details-title">
      <div className="management-card__heading">
        <div>
          <h2 id="payment-details-title">Payment details</h2>
          <p>Payment ID: {payment.id}</p>
        </div>
        <Button
          className="button--secondary button--small"
          type="button"
          onClick={onClose}
        >
          Close
        </Button>
      </div>
      <dl className="profile-details payment-detail-grid">
        <div><dt>Amount</dt><dd>{formatMoney(payment.amount)}</dd></div>
        <div><dt>Method</dt><dd>{payment.method}</dd></div>
        <div><dt>Kind</dt><dd>{payment.kind}</dd></div>
        <div><dt>Payment status</dt><dd><StatusPill status={payment.status} /></dd></div>
        <div><dt>Verification status</dt><dd><StatusPill status={payment.verificationStatus} /></dd></div>
        <div><dt>Transaction reference</dt><dd>{payment.reference || 'Not provided'}</dd></div>
        <div><dt>Paid at</dt><dd>{payment.paidAt ? formatDateTime(payment.paidAt) : 'Not recorded'}</dd></div>
        <div><dt>Verified at</dt><dd>{payment.verifiedAt ? formatDateTime(payment.verifiedAt) : 'Not verified'}</dd></div>
        {payment.verificationNote && (
          <div className="payment-detail-grid__wide">
            <dt>Verification note</dt><dd>{payment.verificationNote}</dd>
          </div>
        )}
      </dl>
      <section className="payment-detail-section" aria-labelledby="payment-refunds-title">
        <h3 id="payment-refunds-title">Refunds</h3>
        {(payment.refunds || []).length === 0 ? (
          <p className="muted-copy">No refunds recorded.</p>
        ) : (
          <ul className="payment-event-list">
            {payment.refunds.map((refund) => (
              <li key={refund.id}>
                <span>{formatMoney(refund.amount)} · {refund.method} · {refund.reason}</span>
                <span><StatusPill status={refund.status} /> · {formatDateTime(refund.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="payment-detail-section" aria-labelledby="payment-events-title">
        <h3 id="payment-events-title">Payment history</h3>
        {(payment.actions || []).length === 0 ? (
          <p className="muted-copy">No additional payment events.</p>
        ) : (
          <ul className="payment-event-list">
            {payment.actions.map((action) => (
              <li key={action.id}>
                <span>{action.action}{action.details ? ` · ${action.details}` : ''}</span>
                <time dateTime={action.createdAt}>{formatDateTime(action.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
      {children}
    </section>
  );
}
