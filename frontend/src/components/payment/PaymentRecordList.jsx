import Button from '../Button.jsx';
import StatusPill from '../StatusPill.jsx';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';

function paymentTarget(payment) {
  if (payment.reservationId) return `Reservation ${payment.reservationId}`;
  if (payment.sessionId) return `Session ${payment.sessionId}`;
  if (payment.holdId) return `Reservation hold ${payment.holdId}`;
  return 'Unlinked payment';
}

export default function PaymentRecordList({ payments, onDetails, emptyMessage = 'No payment records.' }) {
  if (payments.length === 0) {
    return (
      <div className="empty-state empty-state--compact">
        <h3>No payments to show</h3>
        <p>{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table className="management-table payment-table">
        <thead>
          <tr>
            <th scope="col">Created</th>
            <th scope="col">Amount</th>
            <th scope="col">Method / kind</th>
            <th scope="col">Payment status</th>
            <th scope="col">Verification</th>
            <th scope="col">Association</th>
            <th scope="col">Reference</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id}>
              <td data-label="Created">{formatDateTime(payment.createdAt)}</td>
              <td data-label="Amount">{formatMoney(payment.amount)}</td>
              <td data-label="Method / kind">
                {payment.method}
                <span className="table-secondary">{payment.kind}</span>
              </td>
              <td data-label="Payment status"><StatusPill status={payment.status} /></td>
              <td data-label="Verification">
                <StatusPill status={payment.verificationStatus} />
              </td>
              <td data-label="Association" className="payment-target">{paymentTarget(payment)}</td>
              <td data-label="Reference">{payment.reference || '—'}</td>
              <td data-label="Details">
                <Button
                  className="button--secondary button--small"
                  type="button"
                  onClick={() => onDetails(payment)}
                >
                  View details
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
