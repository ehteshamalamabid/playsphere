import { formatMoney } from '../utils/dashboardFormatters.js';
import { hasSalesActivity } from '../utils/salesChart.js';

const dateFormatter = new Intl.DateTimeFormat('en-BD', {
  dateStyle: 'medium',
  timeZone: 'Asia/Dhaka',
});
const chartWidth = 1000;
const chartHeight = 340;
const padding = { top: 24, right: 24, bottom: 46, left: 86 };

function axisLabel(value) {
  const sign = value < 0 ? '- ' : '';
  const amount = Math.abs(value);
  if (amount >= 1_000_000) return `${sign}৳${(amount / 1_000_000).toFixed(1)}m`;
  if (amount >= 1_000) return `${sign}৳${(amount / 1_000).toFixed(1)}k`;
  return `${sign}৳${Math.round(amount)}`;
}

function visibleLabel(index, length, period) {
  if (period === 'daily') return index % 4 === 0;
  if (period === 'monthly') return index % 5 === 0 || index === length - 1;
  return true;
}

export default function SalesChart({ report, period, loading, error }) {
  if (loading) {
    return <div className="chart-state" role="status">Loading sales data…</div>;
  }
  if (error) {
    return <div className="chart-state chart-state--error" role="alert">{error}</div>;
  }
  if (!report || !report.buckets?.length) {
    return <div className="chart-state">Sales data is unavailable for this period.</div>;
  }

  const hasActivity = hasSalesActivity(report);
  const totals = [
    ['Gross verified collections', report.totals.gross],
    ['Processed refunds', report.totals.refunds],
    ['Net collections', report.totals.net],
  ];
  const periodEnd = new Date(Date.parse(report.endAt) - 1);
  const periodLabel = `${dateFormatter.format(new Date(report.startAt))} – ${dateFormatter.format(periodEnd)}`;
  if (!hasActivity) {
    return (
      <div className="sales-chart">
        <div className="sales-chart__totals" aria-label="Sales totals for selected period">
          {totals.map(([label, amount]) => (
            <div className="sales-chart__total" key={label}>
              <span>{label}</span>
              <strong>{formatMoney(amount)}</strong>
            </div>
          ))}
        </div>
        <div className="empty-state empty-state--compact sales-chart__empty">
          <h3>No sales activity in this period</h3>
          <p>Verified payment allocations and processed refunds will appear here.</p>
        </div>
        <p className="sales-chart__timezone">
          {periodLabel} · Asia/Dhaka
        </p>
      </div>
    );
  }

  const series = [
    { key: 'gross', label: 'Gross verified collections', className: 'sales-chart__line--gross' },
    { key: 'refunds', label: 'Processed refunds', className: 'sales-chart__line--refunds' },
    { key: 'net', label: 'Net collections', className: 'sales-chart__line--net' },
  ];
  const values = report.buckets.flatMap((bucket) => (
    series.map(({ key }) => Number(bucket[key]))
  ));
  const minimum = Math.min(0, ...values);
  let maximum = Math.max(0, ...values);
  if (maximum === minimum) maximum = minimum + 1;
  const range = maximum - minimum;
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const x = (index) => padding.left + (
    report.buckets.length === 1
      ? plotWidth / 2
      : (index / (report.buckets.length - 1)) * plotWidth
  );
  const y = (value) => padding.top + ((maximum - value) / range) * plotHeight;
  const tickCount = 4;
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => (
    minimum + (range * index) / tickCount
  ));
  const lines = series.map(({ key, ...item }) => ({
    ...item,
    key,
    points: report.buckets.map((bucket, index) => ({
      x: x(index),
      y: y(Number(bucket[key])),
      bucket,
      value: bucket[key],
    })),
  }));
  return (
    <div className="sales-chart">
      <div className="sales-chart__totals" aria-label="Sales totals for selected period">
        {totals.map(([label, amount]) => (
          <div className="sales-chart__total" key={label}>
            <span>{label}</span>
            <strong>{formatMoney(amount)}</strong>
          </div>
        ))}
      </div>
      <div className="sales-chart__plot">
        <svg
          className="sales-chart__svg"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-label={`Sales chart for the ${period} period in BDT`}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                className="sales-chart__gridline"
                x1={padding.left}
                x2={chartWidth - padding.right}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text className="sales-chart__axis-label" x={padding.left - 12} y={y(tick) + 4}>
                {axisLabel(tick)}
              </text>
            </g>
          ))}
          {lines.map(({ key, className, points }) => (
            <g key={key}>
              <polyline
                className={`sales-chart__line ${className}`}
                points={points.map((point) => `${point.x},${point.y}`).join(' ')}
              />
              {points.map(({ x: pointX, y: pointY, bucket, value }) => (
                <circle
                  className={`sales-chart__point ${className}`}
                  key={`${key}-${bucket.key}`}
                  cx={pointX}
                  cy={pointY}
                  r="3"
                >
                  <title>
                    {`${bucket.label}: ${key === 'gross' ? 'gross collections' : key === 'refunds' ? 'processed refunds' : 'net collections'} ${formatMoney(value)}`}
                  </title>
                </circle>
              ))}
            </g>
          ))}
          {report.buckets.map((bucket, index) => (
            visibleLabel(index, report.buckets.length, period) && (
              <text
                className="sales-chart__axis-label"
                key={bucket.key}
                x={x(index)}
                y={chartHeight - 14}
                textAnchor="middle"
              >
                {bucket.label}
              </text>
            )
          ))}
        </svg>
      </div>
      <ul className="sales-chart__legend" aria-label="Chart legend">
        {series.map((item) => (
          <li key={item.key}>
            <span className={`sales-chart__legend-swatch ${item.className}`} aria-hidden="true" />
            {item.label}
          </li>
        ))}
      </ul>
      <p className="sales-chart__timezone">
        {periodLabel} · Asia/Dhaka. Net collections equal verified allocated payments less processed refunds in the selected window.
      </p>
    </div>
  );
}
