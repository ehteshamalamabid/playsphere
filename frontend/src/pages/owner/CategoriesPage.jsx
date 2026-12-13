import { useEffect, useState } from 'react';
import Button from '../../components/Button.jsx';
import FormField from '../../components/FormField.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import CategoryImage from '../../components/CategoryImage.jsx';
import CategoryDescription from '../../components/CategoryDescription.jsx';
import CategoryDescriptionField from '../../components/CategoryDescriptionField.jsx';
import CategoryImagePicker from '../../components/CategoryImagePicker.jsx';
import {
  createCategory,
  getCategories,
  removeCategoryImage,
  setCategoryActive,
  uploadCategoryImage,
  updateCategory,
} from '../../services/ownerManagementService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatMoney } from '../../utils/dashboardFormatters.js';
import { saveCategoryWithImage } from '../../utils/categoryImage.js';
import {
  categoryDescriptionFormValue,
  normalizeCategoryDescription,
} from '../../utils/categoryDescription.js';
import { validateCategoryDetails } from '../../utils/managementValidation.js';

function FeedbackMessage({ message, type = 'error' }) {
  if (!message) return null;
  return (
    <div className={`notice notice--${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {message}
    </div>
  );
}

function categoryOrder(categories) {
  return [...categories].sort((left, right) => left.name.localeCompare(right.name));
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [createForm, setCreateForm] = useState({
    name: '',
    description: '',
    baseHourlyRate: '',
  });
  const [createImage, setCreateImage] = useState(null);
  const [createErrors, setCreateErrors] = useState({});
  const [createError, setCreateError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', description: '', baseHourlyRate: '' });
  const [editImage, setEditImage] = useState(null);
  const [removeEditImage, setRemoveEditImage] = useState(false);
  const [editErrors, setEditErrors] = useState({});
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [busyStatusId, setBusyStatusId] = useState(null);

  useEffect(() => {
    let active = true;
    setCategories(null);
    setLoadError('');

    getCategories()
      .then((result) => {
        if (active) setCategories(result);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  function updateCreateField(event) {
    const { name, value } = event.target;
    setCreateForm((current) => ({ ...current, [name]: value }));
    setCreateErrors((current) => ({ ...current, [name]: undefined }));
    setCreateError('');
  }

  async function handleCreate(event) {
    event.preventDefault();
    const errors = validateCategoryDetails(createForm);
    setCreateErrors(errors);
    setCreateError('');
    setSuccessMessage('');
    if (Object.keys(errors).length > 0) return;

    setIsCreating(true);
    try {
      const result = await saveCategoryWithImage({
        details: {
          name: createForm.name.trim(),
          description: normalizeCategoryDescription(createForm.description),
          baseHourlyRate: createForm.baseHourlyRate,
        },
        imageFile: createImage,
        operations: {
          create: createCategory,
          uploadImage: uploadCategoryImage,
        },
      });
      setCategories((current) => categoryOrder([...(current || []), result.category]));
      setCreateForm({ name: '', description: '', baseHourlyRate: '' });
      setCreateImage(null);
      if (result.imageError) {
        setCreateError(
          `Category created, but its image could not be uploaded: ${getApiErrorMessage(result.imageError)} You can retry from Edit category.`,
        );
      } else {
        setSuccessMessage('Station category created.');
      }
    } catch (error) {
      setCreateError(getApiErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  }

  function beginEdit(category) {
    setEditingCategory(category);
    setEditForm({
      name: category.name,
      description: categoryDescriptionFormValue(category.description),
      baseHourlyRate: String(category.baseHourlyRate),
    });
    setEditImage(null);
    setRemoveEditImage(false);
    setEditErrors({});
    setEditError('');
    setStatusError('');
    setSuccessMessage('');
  }

  async function handleEdit(event) {
    event.preventDefault();
    if (!editingCategory) return;
    const errors = validateCategoryDetails(editForm);
    setEditErrors(errors);
    setEditError('');
    if (Object.keys(errors).length > 0) return;

    const changes = {};
    if (editForm.name.trim() !== editingCategory.name) changes.name = editForm.name.trim();
    const description = normalizeCategoryDescription(editForm.description);
    if (description !== (editingCategory.description ?? null)) {
      changes.description = description;
    }
    if (editForm.baseHourlyRate !== String(editingCategory.baseHourlyRate)) {
      changes.baseHourlyRate = editForm.baseHourlyRate;
    }
    if (Object.keys(changes).length === 0 && !editImage && !removeEditImage) {
      setEditError('Change the category details or image before saving.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const result = await saveCategoryWithImage({
        existingCategory: editingCategory,
        details: changes,
        imageFile: editImage,
        removeImage: removeEditImage,
        operations: {
          update: updateCategory,
          uploadImage: uploadCategoryImage,
          removeImage: removeCategoryImage,
        },
      });
      if (result.imageError) {
        setCategories((current) => current.map((item) => (
          item.id === result.category.id ? result.category : item
        )));
        setEditingCategory(result.category);
        setEditError(
          `${Object.keys(changes).length ? 'Category details were saved, but the image could not be saved' : 'The image could not be saved'}: ${getApiErrorMessage(result.imageError)}`,
        );
        return;
      }
      setCategories((current) => categoryOrder(current.map((item) => (
        item.id === result.category.id ? result.category : item
      ))));
      setEditingCategory(null);
      setEditImage(null);
      setRemoveEditImage(false);
      setSuccessMessage('Station category updated.');
    } catch (error) {
      setEditError(getApiErrorMessage(error));
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function changeActive(category, isActive) {
    setBusyStatusId(category.id);
    setStatusError('');
    setSuccessMessage('');
    try {
      const updatedCategory = await setCategoryActive(category.id, isActive);
      setCategories((current) => current.map((item) => (
        item.id === updatedCategory.id ? updatedCategory : item
      )));
      setConfirmDeactivateId(null);
      setSuccessMessage(isActive ? 'Category activated.' : 'Category deactivated.');
    } catch (error) {
      setStatusError(getApiErrorMessage(error));
    } finally {
      setBusyStatusId(null);
    }
  }

  return (
    <section className="page-section">
      <PageHeading
        eyebrow="Owner management"
        title="Station categories"
        description="Manage facility categories and their base hourly prices."
      />
      <div className="management-stack">
        <section className="management-card" aria-labelledby="create-category-title">
          <div className="management-card__heading">
            <div>
              <h2 id="create-category-title">Create category</h2>
              <p>Base rates must be positive decimal values with no more than two places.</p>
            </div>
          </div>
          <FeedbackMessage message={createError} />
          <FeedbackMessage message={successMessage} type="success" />
          <form className="management-form" onSubmit={handleCreate} noValidate>
            <div className="management-form-grid management-form-grid--compact">
              <FormField
                id="category-name"
                label="Category name"
                name="name"
                maxLength={100}
                required
                value={createForm.name}
                onChange={updateCreateField}
                error={createErrors.name}
              />
              <FormField
                id="category-rate"
                label="Base hourly rate (BDT)"
                name="baseHourlyRate"
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                required
                value={createForm.baseHourlyRate}
                onChange={updateCreateField}
                error={createErrors.baseHourlyRate}
              />
            </div>
            <CategoryDescriptionField
              id="category-description"
              value={createForm.description}
              onChange={(event) => {
                setCreateForm((current) => ({ ...current, description: event.target.value }));
                setCreateErrors((current) => ({ ...current, description: undefined }));
                setCreateError('');
              }}
              error={createErrors.description}
              disabled={isCreating}
            />
            <CategoryImagePicker
              id="create-category-image"
              file={createImage}
              onFileChange={setCreateImage}
              disabled={isCreating}
            />
            <div className="management-form__actions">
              <Button type="submit" disabled={isCreating}>
                {isCreating ? 'Creating…' : 'Create category'}
              </Button>
            </div>
          </form>
        </section>

        <section className="management-card" aria-labelledby="category-list-title">
          <div className="management-card__heading">
            <div>
              <h2 id="category-list-title">Categories</h2>
              <p>Deactivating a category preserves its existing station and booking history.</p>
            </div>
          </div>
          <FeedbackMessage message={statusError} />
          {categories === null && !loadError && (
            <div className="management-state" role="status">Loading categories…</div>
          )}
          {loadError && (
            <div className="management-state management-state--error" role="alert">
              <p>Categories could not be loaded: {loadError}</p>
              <Button
                className="button--secondary button--small"
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </Button>
            </div>
          )}
          {categories?.length === 0 && (
            <div className="empty-state empty-state--compact">
              <h3>No categories yet</h3>
              <p>Create a category before adding stations.</p>
            </div>
          )}
          {categories?.length > 0 && (
            <div className="table-scroll">
              <table className="management-table">
                <thead>
                  <tr>
                    <th scope="col">Category</th>
                    <th scope="col">Photo</th>
                    <th scope="col">Base hourly rate</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr key={category.id}>
                      <td data-label="Category">
                        <strong>{category.name}</strong>
                        <CategoryDescription description={category.description} />
                      </td>
                      <td data-label="Photo">
                        <CategoryImage category={category} compact />
                      </td>
                      <td data-label="Base hourly rate">{formatMoney(category.baseHourlyRate)}</td>
                      <td data-label="Status">
                        <StatusPill status={category.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      <td data-label="Actions">
                        <div className="management-row-actions">
                          <Button
                            className="button--secondary button--small"
                            type="button"
                            onClick={() => beginEdit(category)}
                          >
                            Edit
                          </Button>
                          <Button
                            className="button--secondary button--small"
                            type="button"
                            disabled={busyStatusId === category.id}
                            onClick={() => (
                              category.isActive
                                ? setConfirmDeactivateId(category.id)
                                : changeActive(category, true)
                            )}
                          >
                            {category.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                        {confirmDeactivateId === category.id && (
                          <div className="confirm-action">
                            <span>Deactivate {category.name}?</span>
                            <Button
                              className="button--danger button--small"
                              type="button"
                              disabled={busyStatusId === category.id}
                              onClick={() => changeActive(category, false)}
                            >
                              {busyStatusId === category.id ? 'Saving…' : 'Confirm'}
                            </Button>
                            <Button
                              className="button--secondary button--small"
                              type="button"
                              onClick={() => setConfirmDeactivateId(null)}
                            >
                              Keep active
                            </Button>
                          </div>
                        )}
                        {editingCategory?.id === category.id && (
                          <form className="inline-edit-form" onSubmit={handleEdit} noValidate>
                            <FormField
                              id={`edit-category-name-${category.id}`}
                              label="Category name"
                              maxLength={100}
                              value={editForm.name}
                              onChange={(event) => setEditForm((current) => ({
                                ...current,
                                name: event.target.value,
                              }))}
                              error={editErrors.name}
                            />
                            <FormField
                              id={`edit-category-rate-${category.id}`}
                              label="Base hourly rate (BDT)"
                              type="number"
                              min="0.01"
                              step="0.01"
                              inputMode="decimal"
                              value={editForm.baseHourlyRate}
                              onChange={(event) => setEditForm((current) => ({
                                ...current,
                                baseHourlyRate: event.target.value,
                              }))}
                              error={editErrors.baseHourlyRate}
                            />
                            <CategoryDescriptionField
                              id={`edit-category-description-${category.id}`}
                              value={editForm.description}
                              onChange={(event) => {
                                setEditForm((current) => ({
                                  ...current,
                                  description: event.target.value,
                                }));
                                setEditErrors((current) => ({
                                  ...current,
                                  description: undefined,
                                }));
                                setEditError('');
                              }}
                              error={editErrors.description}
                              disabled={isSavingEdit}
                            />
                            <CategoryImagePicker
                              id={`edit-category-image-${category.id}`}
                              category={editingCategory}
                              file={editImage}
                              onFileChange={setEditImage}
                              removeImage={removeEditImage}
                              onRemoveChange={setRemoveEditImage}
                              disabled={isSavingEdit}
                            />
                            <FeedbackMessage message={editError} />
                            <div className="management-row-actions">
                              <Button type="submit" disabled={isSavingEdit}>
                                {isSavingEdit ? 'Saving…' : 'Save category'}
                              </Button>
                              <Button
                                className="button--secondary"
                                type="button"
                                disabled={isSavingEdit}
                                onClick={() => {
                                  setEditingCategory(null);
                                  setEditImage(null);
                                  setRemoveEditImage(false);
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
