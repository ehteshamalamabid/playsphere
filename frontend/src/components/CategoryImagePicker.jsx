import { useEffect, useState } from 'react';
import CategoryImage from './CategoryImage.jsx';
import Button from './Button.jsx';
import { CATEGORY_IMAGE_ACCEPT, validateCategoryImageFile } from '../utils/categoryImage.js';

export default function CategoryImagePicker({
  id,
  category = null,
  file,
  onFileChange,
  removeImage = false,
  onRemoveChange,
  disabled = false,
}) {
  const [fileError, setFileError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return undefined;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  function handleChange(event) {
    const [selectedFile] = event.target.files || [];
    event.target.value = '';
    if (!selectedFile) return;

    const error = validateCategoryImageFile(selectedFile);
    setFileError(error);
    if (error) {
      onFileChange(null);
      onRemoveChange?.(false);
      return;
    }
    onFileChange(selectedFile);
    onRemoveChange?.(false);
  }

  const preview = file && previewUrl
    ? <img className="category-image-picker__preview" src={previewUrl} alt="Selected category image preview" />
    : removeImage
      ? <CategoryImage category={{ name: category.name, imageUrl: null }} />
      : <CategoryImage category={category || { name: 'Station category', imageUrl: null }} />;

  return (
    <div className="category-image-picker">
      <label className="form-field" htmlFor={id}>
        <span className="form-label">{category?.imageUrl ? 'Category image' : 'Category image (optional)'}</span>
        <span className="category-image-picker__preview-wrap">{preview}</span>
        <input
          className="input category-image-picker__input"
          id={id}
          type="file"
          accept={CATEGORY_IMAGE_ACCEPT}
          aria-invalid={Boolean(fileError)}
          aria-describedby={fileError ? `${id}-error` : undefined}
          disabled={disabled}
          onChange={handleChange}
        />
      </label>
      {fileError && <p className="field-error" id={`${id}-error`} role="alert">{fileError}</p>}
      {file && (
        <div className="category-image-picker__actions">
          <span className="field-help">{file.name}</span>
          <Button
            className="button--secondary button--small"
            type="button"
            disabled={disabled}
            onClick={() => {
              onFileChange(null);
              setFileError('');
            }}
          >
            Clear selection
          </Button>
        </div>
      )}
      {!file && category?.imageUrl && onRemoveChange && (
        <Button
          className="button--secondary button--small"
          type="button"
          disabled={disabled}
          onClick={() => onRemoveChange(!removeImage)}
        >
          {removeImage ? 'Undo image removal' : 'Remove current image'}
        </Button>
      )}
      {removeImage && (
        <p className="field-help" role="status">The image will be removed when you save this category.</p>
      )}
    </div>
  );
}
