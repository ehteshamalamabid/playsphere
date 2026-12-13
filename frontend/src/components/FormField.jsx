export default function FormField({ id, label, error, ...inputProps }) {
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className="form-field">
      <label className="form-label" htmlFor={id}>{label}</label>
      <input
        className={`input${error ? ' input--invalid' : ''}`}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={errorId}
        {...inputProps}
      />
      {error && <p className="field-error" id={errorId}>{error}</p>}
    </div>
  );
}
