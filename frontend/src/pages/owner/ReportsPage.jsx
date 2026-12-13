import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/Button.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import LoadingState from '../../components/LoadingState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import RevenueByCategoryChart from '../../components/RevenueByCategoryChart.jsx';
import SalesChart from '../../components/SalesChart.jsx';
import { getPayments, getRefunds, getReservations, getSessionHistory } from '../../services/operationsService.js';
import { getCategoryRevenueReport, getSalesReport } from '../../services/reportsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';
import { buildOperationalReport } from '../../utils/reportMetrics.js';

export default function ReportsPage() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [range, setRange] = useState('30');
  const [salesPeriod, setSalesPeriod] = useState('weekly');
  const [salesReport, setSalesReport] = useState(null);
  const [salesError, setSalesError] = useState('');
  const [salesLoading, setSalesLoading] = useState(true);
  const [categoryReport, setCategoryReport] = useState(null);
  const [categoryReportError, setCategoryReportError] = useState('');
  const [categoryReportLoading, setCategoryReportLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    setData(null);
    setLoadError('');
    Promise.all([getPayments(), getRefunds(), getSessionHistory(), getReservations()])
      .then(([payments, refunds, sessions, reservations]) => {
        if (active) setData({ payments, refunds, sessions, reservations });
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;
    setSalesReport(null);
    setSalesError('');
    setSalesLoading(true);
    getSalesReport(salesPeriod)
      .then((reportResult) => {
        if (active) setSalesReport(reportResult);
      })
      .catch((error) => {
        if (active) setSalesError(getApiErrorMessage(error));
      })
      .finally(() => {
        if (active) setSalesLoading(false);
      });
    return () => { active = false; };
  }, [salesPeriod, reloadKey]);

  useEffect(() => {
    let active = true;
    setCategoryReport(null);
    setCategoryReportError('');
    setCategoryReportLoading(true);
    getCategoryRevenueReport(range)
      .then((reportResult) => {
        if (active) setCategoryReport(reportResult);
      })
      .catch((error) => {
        if (active) setCategoryReportError(getApiErrorMessage(error));
      })
      .finally(() => {
        if (active) setCategoryReportLoading(false);
      });
    return () => { active = false; };
  }, [range, reloadKey]);

  const report = useMemo(() => {
    if (!data) return null;
    return buildOperationalReport(data, range, now);
  }, [data, range, now]);

  if (loadError) {
    return (
      <ErrorState
        inline
        title="Reports are unavailable"
        message={loadError}
        actionLabel="Try again"
        onAction={() => setReloadKey((key) => key + 1)}
      />
    );
  }
  if (!report) return <LoadingState inline label="Building operational report" />;

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Owner workspace"
        title="Operational reports"
        description="Review verified collections and refunds alongside operational payment, session, and reservation activity."
        actions={(
          <>
            <label className="form-field report-range" htmlFor="report-range">
              <span className="form-label">Activity window</span>
              <select
                className="input"
                id="report-range"
                value={range}
                onChange={(event) => setRange(event.target.value)}
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="all">All available records</option>
              </select>
            </label>
            <Button
              className="button--secondary button--small"
              type="button"
              onClick={() => {
                setNow(Date.now());
                setReloadKey((key) => key + 1);
              }}
            >
              Refresh
            </Button>
          </>
        )}
      />
      <section className="management-card sales-report-card" aria-labelledby="sales-report-title">
        <div className="management-card__heading sales-report-card__heading">
          <div>
            <h2 id="sales-report-title">Sales collections</h2>
            <p>Verified payment allocations less processed refunds, grouped by the event date.</p>
          </div>
          <div className="sales-period-switch" role="group" aria-label="Sales reporting period">
            {['daily', 'weekly', 'monthly'].map((period) => (
              <Button
                className={`button--small${salesPeriod === period ? '' : ' button--secondary'}`}
                key={period}
                type="button"
                aria-pressed={salesPeriod === period}
                onClick={() => setSalesPeriod(period)}
              >
                {period[0].toUpperCase() + period.slice(1)}
              </Button>
            ))}
          </div>
        </div>
        <SalesChart
          report={salesReport}
          period={salesPeriod}
          loading={salesLoading}
          error={salesError}
        />
      </section>
      <section className="management-card category-revenue-card" aria-labelledby="category-revenue-title">
        <div className="management-card__heading">
          <div>
            <h2 id="category-revenue-title">Revenue by station category</h2>
            <p>Verified payment allocations less processed refunds, attributed using saved session/category snapshots.</p>
          </div>
          <span className="muted-copy">
            {categoryReport?.timezone || 'Asia/Dhaka'} · {range === 'all' ? 'All available records' : `Last ${range} days`}
          </span>
        </div>
        <RevenueByCategoryChart
          report={categoryReport}
          loading={categoryReportLoading}
          error={categoryReportError}
        />
      </section>
      <div className="report-metrics">
        <article className="metric-card">
          <p className="metric-card__label">Verified payment records</p>
          <p className="metric-card__value">{report.verifiedPayments.length}</p>
          <p className="metric-card__detail">{formatMoney(report.grossVerified)} recorded</p>
        </article>
        <article className="metric-card">
          <p className="metric-card__label">Processed refunds</p>
          <p className="metric-card__value">{report.processedRefunds.length}</p>
          <p className="metric-card__detail">{formatMoney(report.refunded)} recorded</p>
        </article>
        <article className="metric-card">
          <p className="metric-card__label">Pending payment review</p>
          <p className="metric-card__value">{report.pending.length}</p>
          <p className="metric-card__detail">Includes late payments requiring manual handling</p>
        </article>
        <article className="metric-card">
          <p className="metric-card__label">Upcoming confirmed reservations</p>
          <p className="metric-card__value">{report.upcomingReservations.length}</p>
          <p className="metric-card__detail">All confirmed future reservations</p>
        </article>
      </div>
      <div className="report-grid">
        <section className="management-card" aria-labelledby="report-payments-title">
          <div className="management-card__heading">
            <div>
              <h2 id="report-payments-title">Verified payment activity by method</h2>
              <p>{report.verifiedPayments.length} records · {formatMoney(report.grossVerified)} gross recorded</p>
            </div>
          </div>
          <SummaryRows items={report.paymentMethods} emptyMessage="No verified payments in this window." />
        </section>
        <section className="management-card" aria-labelledby="report-refunds-title">
          <div className="management-card__heading">
            <div>
              <h2 id="report-refunds-title">Processed refunds by method</h2>
              <p>{report.processedRefunds.length} records · {formatMoney(report.refunded)} recorded</p>
            </div>
          </div>
          <SummaryRows items={report.refundMethods} emptyMessage="No processed refunds in this window." />
        </section>
        <section className="management-card" aria-labelledby="report-sessions-title">
          <div className="management-card__heading">
            <div>
              <h2 id="report-sessions-title">Gaming sessions by status</h2>
              <p>{report.sessions.length} session records in the selected window</p>
            </div>
          </div>
          <SummaryRows items={report.sessionGroups} emptyMessage="No session activity in this window." showAmounts={false} />
        </section>
        <section className="management-card" aria-labelledby="report-reservations-title">
          <div className="management-card__heading">
            <div>
              <h2 id="report-reservations-title">Reservation activity</h2>
              <p>{report.reservations.length} reservations in the selected window</p>
            </div>
          </div>
          {report.reservations.length === 0 ? (
            <div className="empty-state empty-state--compact">
              <h3>No reservation activity</h3>
              <p>Reservation records will appear here when available.</p>
            </div>
          ) : (
            <ul className="report-record-list">
              {report.reservations.slice(0, 8).map((reservation) => (
                <li key={reservation.id}>
                  <span>{reservation.station?.stationNumber || 'Station unavailable'} · {reservation.status}</span>
                  <time dateTime={reservation.startAt}>{formatDateTime(reservation.startAt)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="report-disclaimer">
        The sales chart is an operational collections summary, not an authoritative accounting report. Gross is counted from verified payment allocations (not raw payment amounts); refunds are counted when processed, so a period can show refunds for earlier collections. Other report cards remain record-based summaries.
      </p>
    </div>
  );
}

function SummaryRows({ items, emptyMessage, showAmounts = true }) {
  if (items.length === 0) {
    return (
      <div className="empty-state empty-state--compact">
        <h3>No records</h3>
        <p>{emptyMessage}</p>
      </div>
    );
  }
  return (
    <ul className="report-record-list">
      {items.map(([label, values]) => (
        <li key={label}>
          <span>{label.replaceAll('_', ' ')} · {values.count} records</span>
          {showAmounts && <strong>{formatMoney(values.amount)}</strong>}
        </li>
      ))}
    </ul>
  );
}
