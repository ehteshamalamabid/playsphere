export default function StatusPill({ status }) {
  const normalized = String(status || 'UNKNOWN').toUpperCase();
  const modifier = normalized.toLowerCase().replaceAll('_', '-').replace(/[^a-z0-9-]/g, '');

  return <span className={`status-pill status-pill--${modifier}`}>{normalized.replaceAll('_', ' ')}</span>;
}
