import { MAX_CATEGORY_DESCRIPTION_LENGTH } from '../utils/categoryDescription.js';

export default function CategoryDescriptionField({
  id,
  value,
  onChange,
  error,
  disabled = false,
}) {
  const errorId = error ? `${id}-error` : undefined;
  const countId = `${id}-count`;
  const describedBy = [errorId, countId].filter(Boolean).join(' ');

  return (
    <div className="form-field">
      <label className="form-label" htmlFor={id}>Category Description</label>
      <textarea
        className={`input category-description-field${error ? ' input--invalid' : ''}`}
        id={id}
        value={value}
        onChange={onChange}
        maxLength={MAX_CATEGORY_DESCRIPTION_LENGTH}
        rows={3}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        disabled={disabled}
      />
      <div className="category-description-field__meta">
        <span className="field-help" id={countId}>
          {value.length} / {MAX_CATEGORY_DESCRIPTION_LENGTH} characters
        </span>
      </div>
      {error && <p className="field-error" id={errorId}>{error}</p>}
    </div>
  );
}
