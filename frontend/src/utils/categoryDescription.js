export const MAX_CATEGORY_DESCRIPTION_LENGTH = 500;

export function normalizeCategoryDescription(description) {
  if (typeof description !== 'string') return null;
  const trimmed = description.trim();
  return trimmed || null;
}

export function categoryDescriptionFormValue(description) {
  return typeof description === 'string' ? description : '';
}

export function categoryDescriptionError(description) {
  if (description === undefined || description === null) return '';
  if (typeof description !== 'string') return 'Category description must be text.';
  if (description.length > MAX_CATEGORY_DESCRIPTION_LENGTH) {
    return `Category description must be ${MAX_CATEGORY_DESCRIPTION_LENGTH} characters or fewer.`;
  }
  return '';
}

export function categoryDescriptionText(description) {
  return typeof description === 'string' ? description.trim() : '';
}
