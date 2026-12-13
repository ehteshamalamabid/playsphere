export default function LoadingState({ label = 'Loading', inline = false }) {
  if (inline) {
    return <div className="management-state" role="status">{label}</div>;
  }

  return (
    <main className="state-page" aria-live="polite">
      <div className="state-content">
        <span className="loading-indicator" aria-hidden="true" />
        <p>{label}</p>
      </div>
    </main>
  );
}
