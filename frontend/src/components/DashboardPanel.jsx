export default function DashboardPanel({
  id,
  title,
  description,
  state,
  emptyTitle,
  emptyDescription,
  children,
}) {
  const headingId = `${id}-heading`;

  return (
    <section className="dashboard-panel" id={id} aria-labelledby={headingId}>
      <header className="dashboard-panel__header">
        <div>
          <h2 id={headingId}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
      </header>
      {!state || state.items === null ? (
        state?.error ? (
          <div className="panel-state panel-state--error" role="alert">
            <p>{state.error}</p>
          </div>
        ) : (
          <div className="panel-state" role="status">Loading {title.toLowerCase()}…</div>
        )
      ) : state.items.length === 0 ? (
        <div className="empty-state empty-state--compact">
          <h3>{emptyTitle || `No ${title.toLowerCase()} yet`}</h3>
          <p>{emptyDescription || 'There is nothing to show here yet.'}</p>
        </div>
      ) : (
        children(state.items)
      )}
    </section>
  );
}
