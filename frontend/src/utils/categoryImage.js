export const MAX_CATEGORY_IMAGE_BYTES = 5 * 1024 * 1024;
export const CATEGORY_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';

const supportedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function validateCategoryImageFile(file) {
  if (!file) return '';
  if (!supportedImageTypes.has(file.type)) {
    return 'Choose a JPEG, PNG, or WebP image.';
  }
  if (file.size <= 0) return 'The selected image is empty.';
  if (file.size > MAX_CATEGORY_IMAGE_BYTES) {
    return 'Category images must be 5 MB or smaller.';
  }
  return '';
}

export async function saveCategoryWithImage({
  existingCategory = null,
  details,
  imageFile = null,
  removeImage = false,
  operations,
}) {
  const category = existingCategory
    ? Object.keys(details).length > 0
      ? await operations.update(existingCategory.id, details)
      : existingCategory
    : await operations.create(details);

  if (!imageFile && !removeImage) return { category, imageError: null };

  try {
    const updatedCategory = imageFile
      ? await operations.uploadImage(category.id, imageFile)
      : await operations.removeImage(category.id);
    return { category: updatedCategory, imageError: null };
  } catch (imageError) {
    return { category, imageError };
  }
}
