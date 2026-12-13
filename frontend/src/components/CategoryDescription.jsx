import { categoryDescriptionText } from '../utils/categoryDescription.js';

export default function CategoryDescription({ description }) {
  const text = categoryDescriptionText(description);
  if (!text) return null;

  return <p className="category-description">{text}</p>;
}
