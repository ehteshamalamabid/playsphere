import Button from './Button.jsx';

export default function ErrorState({ title, message, actionLabel, onAction, inline = false }) {
  if (inline) {
    return (
      <section className="management-state management-state--error" role="alert">
        <div>
          <h2>{title}</h2>
          <p>{message}</p>
        </div>
        {onAction && (
          <Button type="button" onClick={onAction}>{actionLabel}</Button>
        )}
      </section>
    );
  }

  return (
    <main className="state-page">
      <section className="state-content" aria-labelledby="state-title">
        <p className="eyebrow">PlaySphere</p>
        <h1 id="state-title">{title}</h1>
        <p className="state-message">{message}</p>
        {onAction && (
          <Button type="button" onClick={onAction}>{actionLabel}</Button>
        )}
      </section>
    </main>
  );
}
