import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_CATEGORY_IMAGE_BYTES,
  saveCategoryWithImage,
  validateCategoryImageFile,
} from '../src/utils/categoryImage.js';

test('category image selection accepts supported formats and rejects unsupported or oversized files', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(validateCategoryImageFile({ type, size: 10 }), '');
  }
  assert.match(validateCategoryImageFile({ type: 'image/svg+xml', size: 10 }), /JPEG, PNG, or WebP/);
  assert.match(validateCategoryImageFile({ type: 'image/png', size: 0 }), /empty/);
  assert.match(
    validateCategoryImageFile({ type: 'image/png', size: MAX_CATEGORY_IMAGE_BYTES + 1 }),
    /5 MB or smaller/,
  );
});

test('category form creates the category before uploading its selected image', async () => {
  const calls = [];
  const imageFile = { name: 'console.webp', type: 'image/webp' };
  const result = await saveCategoryWithImage({
    details: {
      name: 'Console',
      description: 'Console gaming area',
      baseHourlyRate: '25.00',
    },
    imageFile,
    operations: {
      async create(details) {
        calls.push(['create', details]);
        return { id: 'category-1', imageUrl: null };
      },
      async uploadImage(categoryId, file) {
        calls.push(['upload', categoryId, file]);
        return { id: categoryId, imageUrl: '/api/categories/category-1/image' };
      },
    },
  });

  assert.deepEqual(calls, [
    ['create', {
      name: 'Console',
      description: 'Console gaming area',
      baseHourlyRate: '25.00',
    }],
    ['upload', 'category-1', imageFile],
  ]);
  assert.equal(result.category.imageUrl, '/api/categories/category-1/image');
  assert.equal(result.imageError, null);
});

test('category editing saves details before replacing or removing the image', async () => {
  const calls = [];
  const existingCategory = { id: 'category-1', name: 'Console', imageUrl: '/old-image' };
  const replacement = { name: 'Premium Console', description: 'Premium display' };
  const result = await saveCategoryWithImage({
    existingCategory,
    details: replacement,
    imageFile: { type: 'image/jpeg' },
    operations: {
      async update(id, details) {
        calls.push(['update', id, details]);
        return { ...existingCategory, ...details };
      },
      async uploadImage(id) {
        calls.push(['upload', id]);
        return { ...existingCategory, ...replacement, imageUrl: '/new-image' };
      },
    },
  });
  assert.deepEqual(calls, [
    ['update', 'category-1', replacement],
    ['upload', 'category-1'],
  ]);
  assert.equal(result.category.imageUrl, '/new-image');

  const removed = await saveCategoryWithImage({
    existingCategory,
    details: {},
    removeImage: true,
    operations: {
      async removeImage(id) {
        assert.equal(id, 'category-1');
        return { ...existingCategory, imageUrl: null };
      },
    },
  });
  assert.equal(removed.category.imageUrl, null);
});

test('image submission failure is returned alongside saved category details for an actionable retry', async () => {
  const savedCategory = { id: 'category-1', name: 'Console', imageUrl: null };
  const uploadError = new Error('Image rejected');
  const result = await saveCategoryWithImage({
    details: { name: 'Console' },
    imageFile: { type: 'image/png' },
    operations: {
      async create() {
        return savedCategory;
      },
      async uploadImage() {
        throw uploadError;
      },
    },
  });
  assert.equal(result.category, savedCategory);
  assert.equal(result.imageError, uploadError);
});
