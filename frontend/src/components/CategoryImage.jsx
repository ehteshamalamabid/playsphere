import { useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient.js';

export default function CategoryImage({ category, compact = false }) {
  const [imageSource, setImageSource] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setImageSource('');
    setUnavailable(false);

    if (!category.imageUrl) return () => {};

    if (/^https:\/\//i.test(category.imageUrl)) {
      setImageSource(category.imageUrl);
      return () => {};
    }

    apiClient.get(category.imageUrl, { responseType: 'blob' })
      .then((response) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(response.data);
        setImageSource(objectUrl);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [category.imageUrl]);

  const className = `category-image${compact ? ' category-image--compact' : ''}`;
  const imageWidth = compact ? 68 : 128;
  const imageHeight = compact ? 46 : 84;
  if (!category.imageUrl || unavailable) {
    return (
      <span
        className={`${className} category-image--placeholder`}
        role="img"
        aria-label={`${category.name} ${category.imageUrl ? 'image unavailable' : 'image placeholder'}`}
      >
        <svg aria-hidden="true" viewBox="0 0 32 32" fill="none">
          <rect x="4" y="6" width="24" height="17" rx="2" />
          <path d="M11 27h10m-5-4v4M8 19l5-5 4 4 3-3 4 4" />
        </svg>
      </span>
    );
  }

  return imageSource
    ? (
      <img
        className={className}
        src={imageSource}
        alt={`${category.name} facility`}
        width={imageWidth}
        height={imageHeight}
        loading="lazy"
        decoding="async"
      />
    )
    : (
      <span className={`${className} category-image--placeholder`} aria-hidden="true">
        <span className="category-image__loading" />
      </span>
    );
}
