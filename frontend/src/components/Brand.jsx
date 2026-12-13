export default function Brand({ compact = false }) {
  return (
    <span className={`brand${compact ? ' brand--compact' : ''}`}>
      <span className="brand__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M6.5 9.5h11a4 4 0 0 1 3.8 5.2l-.8 2.5a2 2 0 0 1-3.3.8l-2.1-1.6H8.9l-2.1 1.6a2 2 0 0 1-3.3-.8l-.8-2.5a4 4 0 0 1 3.8-5.2Z" />
          <path d="M8 11.5v4m-2-2h4m6-1h.01M18 15h.01" />
        </svg>
      </span>
      <span>PlaySphere</span>
    </span>
  );
}
