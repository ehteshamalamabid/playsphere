import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/Button.jsx';
import FormField from '../../components/FormField.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import {
  createStation,
  getCategories,
  getStations,
  updateStation,
} from '../../services/ownerManagementService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';
import { validateStationDetails } from '../../utils/managementValidation.js';

function FeedbackMessage({ message, type = 'error' }) {
  if (!message) return null;
  return (
    <div className={`notice notice--${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {message}
    </div>
  );
}

function CategorySelect({
  id,
  name = 'categoryId',
  label,
  value,
  categories,
  onChange,
  error,
  disabled = false,
}) {
  return (
    <div className="form-field">
      <label className="form-label" htmlFor={id}>{label}</label>
      <select
        className={`input${error ? ' input--invalid' : ''}`}
        id={id}
        name={name}
        value={value}
        onChange={onChange}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        disabled={disabled}
      >
        <option value="">Select a category</option>
        {categories.map((category) => (
          <option
            key={category.id}
            value={category.id}
            disabled={!category.isActive && category.id !== value}
          >
            {category.name}{category.isActive ? '' : ' (inactive)'}
          </option>
        ))}
      </select>
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}

function StationForm({ form, errors, categories, onChange, onSubmit, submitting, onCancel }) {
  const activeCategories = categories.filter((category) => category.isActive);
  return (
    <form className="management-form" onSubmit={onSubmit} noValidate>
      <div className="management-form-grid">
        <FormField
          id="station-number"
          label="Station number"
          name="stationNumber"
          maxLength={50}
          required
          value={form.stationNumber}
          onChange={onChange}
          error={errors.stationNumber}
        />
        <CategorySelect
          id="station-category"
          label="Category"
          value={form.categoryId}
          categories={categories}
          onChange={onChange}
          error={errors.categoryId}
          disabled={!form.categoryId && activeCategories.length === 0}
        />
        <FormField
          id="station-rate-override"
          label="Hourly rate override (BDT, optional)"
          name="hourlyRateOverride"
          type="number"
          min="0.01"
          step="0.01"
          inputMode="decimal"
          value={form.hourlyRateOverride}
          onChange={onChange}
          error={errors.hourlyRateOverride}
        />
      </div>
      {activeCategories.length === 0 && (
        <p className="muted-copy">
          Create or activate a station category before assigning a station.
        </p>
      )}
      <div className="management-form__actions">
        <Button type="submit" disabled={submitting || activeCategories.length === 0}>
          {submitting ? 'Saving…' : 'Save station'}
        </Button>
        {onCancel && (
          <Button
            className="button--secondary"
            type="button"
            disabled={submitting}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export default function StationsPage() {
  const [stations, setStations] = useState(null);
  const [categories, setCategories] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createForm, setCreateForm] = useState({
    stationNumber: '',
    categoryId: '',
    hourlyRateOverride: '',
  });
  const [createErrors, setCreateErrors] = useState({});
  const [createError, setCreateError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [editingStation, setEditingStation] = useState(null);
  const [editForm, setEditForm] = useState({
    stationNumber: '',
    categoryId: '',
    hourlyRateOverride: '',
  });
  const [editErrors, setEditErrors] = useState({});
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    let active = true;
    setStations(null);
    setCategories(null);
    setLoadError('');

    Promise.all([getStations(), getCategories()])
      .then(([stationList, categoryList]) => {
        if (!active) return;
        setStations(stationList);
        setCategories(categoryList);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const filteredStations = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (stations || []).filter((station) => (
      (!query || station.stationNumber.toLowerCase().includes(query)) &&
      (!categoryFilter || station.categoryId === categoryFilter) &&
      (!statusFilter || (station.operationalStatus || station.status) === statusFilter)
    ));
  }, [stations, search, categoryFilter, statusFilter]);

  function handleCreateChange(event) {
    const { name, value } = event.target;
    setCreateForm((current) => ({ ...current, [name]: value }));
    setCreateErrors((current) => ({ ...current, [name]: undefined }));
    setCreateError('');
  }

  async function handleCreate(event) {
    event.preventDefault();
    const errors = validateStationDetails(createForm);
    setCreateErrors(errors);
    setCreateError('');
    setSuccessMessage('');
    if (Object.keys(errors).length > 0) return;

    setIsCreating(true);
    try {
      const body = {
        stationNumber: createForm.stationNumber.trim(),
        categoryId: createForm.categoryId,
      };
      if (createForm.hourlyRateOverride !== '') {
        body.hourlyRateOverride = createForm.hourlyRateOverride;
      }
      const station = await createStation(body);
      setStations((current) => [...(current || []), station].sort(
        (left, right) => left.stationNumber.localeCompare(right.stationNumber),
      ));
      setCreateForm({ stationNumber: '', categoryId: '', hourlyRateOverride: '' });
      setSuccessMessage('Station created.');
    } catch (error) {
      setCreateError(getApiErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  }

  function beginEdit(station) {
    setEditingStation(station);
    setEditForm({
      stationNumber: station.stationNumber,
      categoryId: station.categoryId,
      hourlyRateOverride: station.hourlyRateOverride === null
        ? ''
        : String(station.hourlyRateOverride),
    });
    setEditErrors({});
    setEditError('');
    setSuccessMessage('');
  }

  function handleEditChange(event) {
    const { name, value } = event.target;
    setEditForm((current) => ({ ...current, [name]: value }));
    setEditErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleEdit(event) {
    event.preventDefault();
    if (!editingStation) return;
    const errors = validateStationDetails(editForm);
    setEditErrors(errors);
    setEditError('');
    if (Object.keys(errors).length > 0) return;

    const changes = {};
    if (editForm.stationNumber.trim() !== editingStation.stationNumber) {
      changes.stationNumber = editForm.stationNumber.trim();
    }
    if (editForm.categoryId !== editingStation.categoryId) {
      changes.categoryId = editForm.categoryId;
    }
    const existingRate = editingStation.hourlyRateOverride === null
      ? ''
      : String(editingStation.hourlyRateOverride);
    if (editForm.hourlyRateOverride !== existingRate) {
      changes.hourlyRateOverride = editForm.hourlyRateOverride || null;
    }
    if (Object.keys(changes).length === 0) {
      setEditError('Change the station number, category, or rate before saving.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const updatedStation = await updateStation(editingStation.id, changes);
      setStations((current) => current.map((station) => (
        station.id === updatedStation.id ? updatedStation : station
      )).sort((left, right) => left.stationNumber.localeCompare(right.stationNumber)));
      setEditingStation(null);
      setSuccessMessage('Station details updated.');
    } catch (error) {
      setEditError(getApiErrorMessage(error));
    } finally {
      setIsSavingEdit(false);
    }
  }

  return (
    <section className="page-section">
      <PageHeading
        eyebrow="Owner management"
        title="Stations"
        description="Assign unique station numbers, categories, and optional price overrides."
        actions={(
          <Button
            className="button--secondary button--small"
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={stations === null}
          >
            Refresh
          </Button>
        )}
      />
      <div className="management-stack">
        <section className="management-card" aria-labelledby="create-station-title">
          <div className="management-card__heading">
            <div>
              <h2 id="create-station-title">Add station</h2>
              <p>Stations must use an active category. Leave the override blank to use its base rate.</p>
            </div>
          </div>
          <FeedbackMessage message={createError} />
          <FeedbackMessage message={successMessage} type="success" />
          {categories && (
            <StationForm
              form={createForm}
              errors={createErrors}
              categories={categories}
              onChange={handleCreateChange}
              onSubmit={handleCreate}
              submitting={isCreating}
            />
          )}
        </section>

        <section className="management-card" aria-labelledby="station-list-title">
          <div className="management-card__heading">
            <div>
              <h2 id="station-list-title">Station inventory</h2>
              <p>Operational status is displayed from the backend and is not changed by this form.</p>
            </div>
          </div>
          <div className="management-filters">
            <FormField
              id="station-search"
              label="Search station number"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="e.g. PC-01"
            />
            <div className="form-field">
              <label className="form-label" htmlFor="station-category-filter">Category</label>
              <select
                className="input"
                id="station-category-filter"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="">All categories</option>
                {(categories || []).map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="station-status-filter">Status</label>
              <select
                className="input"
                id="station-status-filter"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="">All statuses</option>
                {['AVAILABLE', 'RESERVED', 'IN_USE', 'MAINTENANCE', 'INACTIVE'].map((status) => (
                  <option key={status} value={status}>{status.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
          </div>
          {loadError && (
            <div className="management-state management-state--error" role="alert">
              <p>Station inventory could not be loaded: {loadError}</p>
              <Button
                className="button--secondary button--small"
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </Button>
            </div>
          )}
          {stations === null && !loadError && (
            <div className="management-state" role="status">Loading stations and categories…</div>
          )}
          {stations && filteredStations.length === 0 && (
            <div className="empty-state empty-state--compact">
              <h3>{stations.length ? 'No matching stations' : 'No stations yet'}</h3>
              <p>{stations.length
                ? 'Change or clear the selected filters.'
                : 'Add a station after creating an active category.'}
              </p>
            </div>
          )}
          {stations && filteredStations.length > 0 && (
            <div className="table-scroll">
              <table className="management-table">
                <thead>
                  <tr>
                    <th scope="col">Station</th>
                    <th scope="col">Category</th>
                    <th scope="col">Hourly rate</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStations.map((station) => (
                    <tr key={station.id}>
                      <td data-label="Station">{station.stationNumber}</td>
                      <td data-label="Category">{station.category?.name || 'Unavailable'}</td>
                      <td data-label="Hourly rate">
                        {formatMoney(station.hourlyRateOverride ?? station.category?.baseHourlyRate)}
                        <span className="table-secondary">
                          {station.hourlyRateOverride === null ? 'Category base rate' : 'Station override'}
                        </span>
                      </td>
                      <td data-label="Status">
                        <StatusPill status={station.operationalStatus || station.status} />
                        {station.upcomingReservation && (
                          <span className="table-secondary">
                            {station.upcomingReservation.customerName} · {formatDateTime(station.upcomingReservation.startAt)} – {formatDateTime(station.upcomingReservation.endAt)}
                          </span>
                        )}
                      </td>
                      <td data-label="Actions">
                        <Button
                          className="button--secondary button--small"
                          type="button"
                          onClick={() => beginEdit(station)}
                        >
                          Edit details
                        </Button>
                        {editingStation?.id === station.id && categories && (
                          <form className="inline-edit-form" onSubmit={handleEdit} noValidate>
                            <FormField
                              id={`edit-station-number-${station.id}`}
                              label="Station number"
                              name="stationNumber"
                              maxLength={50}
                              value={editForm.stationNumber}
                              onChange={handleEditChange}
                              error={editErrors.stationNumber}
                            />
                            <CategorySelect
                              id={`edit-station-category-${station.id}`}
                              label="Category"
                              value={editForm.categoryId}
                              categories={categories}
                              onChange={handleEditChange}
                              error={editErrors.categoryId}
                            />
                            <FormField
                              id={`edit-station-rate-${station.id}`}
                              label="Hourly rate override (BDT, optional)"
                              name="hourlyRateOverride"
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={editForm.hourlyRateOverride}
                              onChange={handleEditChange}
                              error={editErrors.hourlyRateOverride}
                            />
                            <FeedbackMessage message={editError} />
                            <div className="management-row-actions">
                              <Button type="submit" disabled={isSavingEdit}>
                                {isSavingEdit ? 'Saving…' : 'Save details'}
                              </Button>
                              <Button
                                className="button--secondary"
                                type="button"
                                disabled={isSavingEdit}
                                onClick={() => setEditingStation(null)}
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
