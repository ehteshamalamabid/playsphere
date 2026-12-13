import { formatMoney } from '../utils/dashboardFormatters.js';

const colors = ['#557b5a', '#b48355', '#63839a', '#9a6b60', '#8d8a57', '#687d72', '#a0798c'];

export default function RevenueByCategoryChart({ report, loading, error }) {
  if (loading) return <div className="chart-state" role="status">Loading category revenue…</div>;
  if (error) return <div className="chart-state chart-state--error" role="alert">{error}</div>;
  if (!report || !Array.isArray(report.categories)) {
    return <div className="chart-state">Category revenue is unavailable.</div>;
  }
  const categories = report.categories.filter((category) => Number(category.net) > 0);
  const total = categories.reduce((sum, category) => sum + Number(category.net), 0);
  if (total <= 0) {
    return (
      <div className="empty-state empty-state--compact">
        <h3>No category revenue in this period</h3>
        <p>Verified allocated payments will appear after any processed refunds are deducted.</p>
      </div>
    );
  }
  let cursor = 0;
  const stops = categories.map((category) => {
    const start = cursor;
    cursor += (Number(category.net) / total) * 100;
    const categoryIndex = report.categories.indexOf(category);
    return `${colors[categoryIndex % colors.length]} ${start}% ${cursor}%`;
  });
  return (
    <div className="category-revenue-chart">
      <div
        className="category-revenue-chart__donut"
        role="img"
        aria-label={`Net revenue by category, total ${formatMoney(report.totals.net)}`}
        style={{ background: `conic-gradient(${stops.join(', ')})` }}
      >
        <div className="category-revenue-chart__center">
          <span>Net revenue</span>
          <strong>{formatMoney(report.totals.net)}</strong>
        </div>
      </div>
      <ul className="category-revenue-chart__legend" aria-label="Revenue by category">
        {report.categories.map((category, index) => (
          <li key={category.name}>
            <span
              className="category-revenue-chart__swatch"
              style={{ backgroundColor: colors[index % colors.length] }}
              aria-hidden="true"
            />
            <span className="category-revenue-chart__name">{category.name}</span>
            <strong>{formatMoney(category.net)}</strong>
            <span>{category.percentage}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
