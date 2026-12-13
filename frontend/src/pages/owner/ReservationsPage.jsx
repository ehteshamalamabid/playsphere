import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/Button.jsx';
import FeedbackMessage from '../../components/FeedbackMessage.jsx';
import FormField from '../../components/FormField.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import CustomerSearch from '../../components/CustomerSearch.jsx';
import { cancelReservation } from '../../services/ownerManagementService.js';
import {
  checkReservationAvailability,
  createReservation,
  getCategories,
  getReservations,
  getStations,
  markReservationNoShow,
} from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatCafeDate, formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';
import {
  dhakaDateTimeInputToIso,
  formatDhakaDateTimeInput,
  getReservationIntervalErrors,
} from '../../utils/cafeDateTime.js';

function reservationCustomer(reservation) {
  return reservation.customer?.name || reservation.guestName || 'Guest';
}

const emptyCreateForm = {
  categoryId: '',
  stationId: '',
  customerType: 'registered',
  guestName: '',
  guestContact: '',
  startAt: '',
  endAt: '',
};

export default function ReservationsPage({ role = 'OWNER' }) {
  const canCreate = ['EMPLOYEE', 'OWNER'].includes(role);
  const [reservations, setReservations] = useState(null);
  const [stations, setStations] = useState(canCreate ? null : []);
  const [categories, setCategories] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedGuest, setSelectedGuest] = useState(null);
  const [createAvailability, setCreateAvailability] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [cancelError, setCancelError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [createForm, setCreateForm] = useState(emptyCreateForm);
  const [createErrors, setCreateErrors] = useState({});
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    let active = true;
    setReservations(null);
    setStations(canCreate ? null : []);
    setLoadError('');

    Promise.all([
      getReservations(),
      canCreate ? getStations() : Promise.resolve([]),
      canCreate ? getCategories() : Promise.resolve([]),
    ])
      .then(([items, stationList, categoryList]) => {
        if (!active) return;
        setReservations(items);
        setStations(stationList);
        setCategories(categoryList);
      })
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [reloadKey, canCreate]);

  const filteredReservations = useMemo(() => (
    (reservations || []).filter((reservation) => {
      const reservationDate = formatCafeDate(reservation.startAt);
      const customer = reservationCustomer(reservation).toLowerCase();
      const station = (reservation.station?.stationNumber || '').toLowerCase();
      return (
        (!statusFilter || reservation.status === statusFilter) &&
        (!fromDate || reservationDate >= fromDate) &&
        (!toDate || reservationDate <= toDate) &&
        (!search.trim() || customer.includes(search.trim().toLowerCase()) ||
          station.includes(search.trim().toLowerCase()))
      );
    })
  ), [reservations, statusFilter, fromDate, toDate, search]);
  const earliestInput = formatDhakaDateTimeInput(Date.now() + 60 * 1000);

  function updateCreateField(event) {
    const { name, value } = event.target;
    setCreateForm((current) => ({ ...current, [name]: value }));
    setCreateErrors((current) => ({ ...current, [name]: undefined }));
    setCreateAvailability(null);
    if (name === 'customerType') {
      setSelectedCustomer(null);
      setSelectedGuest(null);
    }
    if (['guestName', 'guestContact'].includes(name)) setSelectedGuest(null);
    setCreateError('');
  }

  async function checkCreateAvailability() {
    const errors = getReservationIntervalErrors(createForm.startAt, createForm.endAt);
    if (!createForm.stationId) errors.stationId = 'Select a station.';
    if (Object.keys(errors).length > 0) {
      setCreateErrors(errors);
      setCreateAvailability(null);
      return;
    }
    setIsCreating(true);
    setCreateError('');
    setCreateAvailability(null);
    try {
      const result = await checkReservationAvailability({
        stationId: createForm.stationId,
        startAt: dhakaDateTimeInputToIso(createForm.startAt),
        endAt: dhakaDateTimeInputToIso(createForm.endAt),
      });
      setCreateAvailability(result);
      if (!result.available) setCreateError('The selected station is not available for that time.');
    } catch (error) {
      setCreateError(getApiErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  }

  async function handleCreateReservation(event) {
    event.preventDefault();
    const errors = getReservationIntervalErrors(createForm.startAt, createForm.endAt);
    if (!createForm.stationId) errors.stationId = 'Select a station.';
    if (createForm.customerType === 'registered' && !selectedCustomer) {
      errors.customerId = 'Search for and select a registered customer.';
    }
    if (createForm.customerType === 'guest' && !createForm.guestName.trim()) {
      errors.guestName = 'Enter the guest name.';
    }
    if (
      createForm.customerType === 'guest' &&
      createForm.guestContact.trim().length > 100
    ) {
      errors.guestContact = 'Guest contact must be at most 100 characters.';
    }
    setCreateErrors(errors);
    setCreateError('');
    setSuccessMessage('');
    if (Object.keys(errors).length > 0) return;

    if (!createAvailability?.available) {
      setCreateError('Check that the selected station and time are available before creating the reservation.');
      return;
    }
    const interval = {
      stationId: createForm.stationId,
      startAt: dhakaDateTimeInputToIso(createForm.startAt),
      endAt: dhakaDateTimeInputToIso(createForm.endAt),
    };
    setIsCreating(true);
    try {
      const availability = await checkReservationAvailability(interval);
      if (!availability.available) {
        throw new Error(
          availability.reason
            ? `The selected time is unavailable (${availability.reason.replaceAll('_', ' ').toLowerCase()}).`
            : 'The selected time is unavailable.',
        );
      }
      const identity = createForm.customerType === 'registered'
        ? { customerId: selectedCustomer.id }
        : {
            guestName: createForm.guestName.trim(),
            ...(createForm.guestContact.trim()
              ? { guestContact: createForm.guestContact.trim() }
              : {}),
          };
      const reservation = await createReservation({ ...interval, ...identity });
      setReservations((current) => [reservation, ...(current || [])]);
      setCreateForm(emptyCreateForm);
      setSelectedCustomer(null);
      setSelectedGuest(null);
      setCreateAvailability(null);
      setCreateErrors({});
      setSuccessMessage('Reservation created and confirmed by the backend.');
    } catch (error) {
      setCreateError(getApiErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  }

  async function handleReservationAction(reservation, action) {
    setBusyAction(reservation.id);
    setCancelError('');
    setSuccessMessage('');
    try {
      const updatedReservation = action === 'cancel'
        ? await cancelReservation(reservation.id)
        : await markReservationNoShow(reservation.id);
      setReservations((current) => current.map((item) => (
        item.id === updatedReservation.id ? updatedReservation : item
      )));
      setConfirmation(null);
      setSuccessMessage(action === 'cancel'
        ? 'Reservation cancelled. Any eligible advance refund was handled by the backend.'
        : 'Reservation marked as no-show.');
    } catch (error) {
      setCancelError(getApiErrorMessage(error));
    } finally {
      setBusyAction('');
    }
  }

  return (
    <section className="page-section">
      <PageHeading
        eyebrow={canCreate ? 'Café operations' : 'Owner management'}
        title={canCreate ? 'Reservation operations' : 'Reservations'}
        description={canCreate
          ? 'Create registered-customer or guest bookings and manage reservation status.'
          : 'Review booking status and scheduled times in the Asia/Dhaka timezone.'}
        actions={(
          <Button
            className="button--secondary button--small"
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={reservations === null && !loadError}
          >
            Refresh
          </Button>
        )}
      />
      {canCreate && (
        <section className="management-card" aria-labelledby="create-reservation-title">
          <div className="management-card__heading">
            <div>
              <h2 id="create-reservation-title">Create reservation</h2>
              <p>
                Times use Asia/Dhaka. The backend checks availability again when confirming the booking.
              </p>
            </div>
          </div>
          <FeedbackMessage message={createError} />
          {stations === null && !loadError && (
            <div className="management-state" role="status">Loading stations…</div>
          )}
          {stations && (
            <form className="management-form" onSubmit={handleCreateReservation} noValidate>
              <div className="management-form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="reservation-station">Station</label>
                  <select
                    className={`input${createErrors.stationId ? ' input--invalid' : ''}`}
                    id="reservation-station"
                    name="stationId"
                    value={createForm.stationId}
                    onChange={updateCreateField}
                    aria-invalid={Boolean(createErrors.stationId)}
                    aria-describedby={createErrors.stationId ? 'reservation-station-error' : undefined}
                    required
                  >
                    <option value="">Select a station</option>
                    {stations.filter((station) => !createForm.categoryId ||
                      station.categoryId === createForm.categoryId).map((station) => (
                      <option
                        key={station.id}
                        value={station.id}
                        disabled={['MAINTENANCE', 'INACTIVE'].includes(station.status)}
                      >
                        {station.stationNumber} · {station.category?.name || 'Station'} · {station.status}
                      </option>
                    ))}
                  </select>
                  {createErrors.stationId && (
                    <p className="field-error" id="reservation-station-error">
                      {createErrors.stationId}
                    </p>
                  )}
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="reservation-customer-type">Booking for</label>
                  <select
                    className="input"
                    id="reservation-customer-type"
                    name="customerType"
                    value={createForm.customerType}
                    onChange={updateCreateField}
                  >
                    <option value="registered">Registered customer</option>
                    <option value="guest">Guest</option>
                  </select>
                </div>
                {createForm.customerType === 'registered' ? (
                  <div>
                    <CustomerSearch
                      mode="registered"
                      label="Search customer by email or contact number"
                      selectedId={selectedCustomer?.id || ''}
                      onSelect={(customer) => {
                        setSelectedCustomer(customer);
                        if (!customer) return;
                        setCreateErrors((current) => ({ ...current, customerId: undefined }));
                        setCreateError('');
                      }}
                    />
                    {selectedCustomer && (
                      <p className="inline-result" role="status">
                        Selected: {selectedCustomer.name} · {selectedCustomer.email}
                      </p>
                    )}
                    {createErrors.customerId && <p className="field-error">{createErrors.customerId}</p>}
                  </div>
                ) : (
                  <>
                    <CustomerSearch
                      mode="guest"
                      label="Find an existing guest by name or contact"
                      selectedId={selectedGuest?.id || ''}
                      onSelect={(guest) => {
                        setSelectedGuest(guest);
                        if (!guest) return;
                        setCreateForm((current) => ({
                          ...current,
                          guestName: guest.name,
                          guestContact: guest.contactNumber || '',
                        }));
                        setCreateErrors((current) => ({
                          ...current,
                          guestName: undefined,
                        }));
                      }}
                    />
                    {selectedGuest && (
                      <p className="inline-result" role="status">
                        Selected guest: {selectedGuest.name}
                        {selectedGuest.contactNumber ? ` · ${selectedGuest.contactNumber}` : ''}
                      </p>
                    )}
                    <FormField
                      id="reservation-guest-name"
                      label="Guest name"
                      name="guestName"
                      maxLength={100}
                      value={createForm.guestName}
                      onChange={updateCreateField}
                      error={createErrors.guestName}
                      required
                    />
                    <FormField
                      id="reservation-guest-contact"
                      label="Guest contact (optional)"
                      name="guestContact"
                      maxLength={100}
                      value={createForm.guestContact}
                      onChange={updateCreateField}
                      error={createErrors.guestContact}
                    />
                  </>
                )}
                <div className="form-field">
                  <label className="form-label" htmlFor="reservation-category">Category</label>
                  <select
                    className="input"
                    id="reservation-category"
                    name="categoryId"
                    value={createForm.categoryId}
                    onChange={(event) => {
                      updateCreateField(event);
                      setCreateForm((current) => ({ ...current, categoryId: event.target.value, stationId: '' }));
                    }}
                    required
                  >
                    <option value="">Select a category</option>
                    {categories.filter((category) => category.isActive).map((category) => (
                      <option key={category.id} value={category.id}>{category.name}</option>
                    ))}
                  </select>
                </div>
                <FormField
                  id="reservation-start-at"
                  label="Start time (Dhaka)"
                  type="datetime-local"
                  name="startAt"
                  min={earliestInput}
                  value={createForm.startAt}
                  onChange={updateCreateField}
                  error={createErrors.startAt}
                  required
                />
                <FormField
                  id="reservation-end-at"
                  label="End time (Dhaka)"
                  type="datetime-local"
                  min={createForm.startAt || earliestInput}
                  value={createForm.endAt}
                  onChange={(event) => {
                    setCreateForm((current) => ({ ...current, endAt: event.target.value }));
                    setCreateErrors((current) => ({ ...current, endAt: undefined }));
                  }}
                  error={createErrors.endAt}
                  required
                />
              </div>
              {createAvailability?.available && (
                <p className="inline-result" role="status">Selected station is available. The server will recheck during creation.</p>
              )}
              <div className="management-form__actions">
                <Button
                  type="button"
                  className="button--secondary"
                  onClick={checkCreateAvailability}
                  disabled={isCreating || stations.length === 0}
                >
                  {isCreating ? 'Checking availability…' : 'Check availability'}
                </Button>
                <Button type="submit" disabled={isCreating || !createAvailability?.available}>
                  {isCreating ? 'Creating…' : 'Create reservation'}
                </Button>
              </div>
            </form>
          )}
        </section>
      )}
      <section className="management-card" aria-labelledby="reservation-list-title">
        <div className="management-card__heading">
          <div>
            <h2 id="reservation-list-title">Reservation activity</h2>
            <p>
              Prices shown are the snapshots recorded when each reservation was created.
              {canCreate ? ' Guest contact details are visible only to authorized staff.' : ''}
            </p>
          </div>
        </div>
        <FeedbackMessage message={cancelError} />
        <FeedbackMessage message={successMessage} type="success" />
        <div className="management-filters management-filters--reservations">
          <FormField
            id="reservation-search"
            label="Search customer or station"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="form-field">
            <label className="form-label" htmlFor="reservation-status-filter">Status</label>
            <select
              className="input"
              id="reservation-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">All statuses</option>
              {['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'].map((status) => (
                <option key={status} value={status}>{status.replace('_', ' ')}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="reservation-from-date">From date (Dhaka)</label>
            <input
              className="input"
              id="reservation-from-date"
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="reservation-to-date">To date (Dhaka)</label>
            <input
              className="input"
              id="reservation-to-date"
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(event) => setToDate(event.target.value)}
            />
          </div>
        </div>
        {loadError && (
          <div className="management-state management-state--error" role="alert">
            <p>Reservations could not be loaded: {loadError}</p>
            <Button
              className="button--secondary button--small"
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </Button>
          </div>
        )}
        {reservations === null && !loadError && (
          <div className="management-state" role="status">Loading reservations…</div>
        )}
        {reservations && filteredReservations.length === 0 && (
          <div className="empty-state empty-state--compact">
            <h3>{reservations.length ? 'No matching reservations' : 'No reservations yet'}</h3>
            <p>{reservations.length
              ? 'Adjust the selected filters to see other reservations.'
              : 'Reservation activity will appear here when available.'}
            </p>
          </div>
        )}
        {reservations && filteredReservations.length > 0 && (
          <div className="table-scroll">
            <table className="management-table reservation-table">
              <thead>
                <tr>
                  <th scope="col">Customer / guest</th>
                  <th scope="col">Station</th>
                  <th scope="col">Scheduled time</th>
                  <th scope="col">Price snapshot</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReservations.map((reservation) => {
                  const canCancel = reservation.status === 'CONFIRMED' &&
                    Date.parse(reservation.startAt) > Date.now();
                  const canMarkNoShow = reservation.status === 'CONFIRMED' &&
                    Date.parse(reservation.startAt) <= Date.now() &&
                    !reservation.session;
                  const pendingAction = confirmation?.reservationId === reservation.id
                    ? confirmation.action
                    : null;
                  return (
                    <tr key={reservation.id}>
                      <td data-label="Customer / guest">
                        {reservationCustomer(reservation)}
                        <details className="reservation-details">
                          <summary>View details</summary>
                          <span>ID: {reservation.id}</span>
                          {reservation.customer?.id && (
                            <span>Customer account: {reservation.customer.id}</span>
                          )}
                          {reservation.guestContact && (
                            <span>Guest contact: {reservation.guestContact}</span>
                          )}
                        </details>
                      </td>
                      <td data-label="Station">
                        {reservation.station?.stationNumber || 'Station unavailable'}
                      </td>
                      <td data-label="Scheduled time">
                        <time dateTime={reservation.startAt}>{formatDateTime(reservation.startAt)}</time>
                        <span className="table-secondary">Until {formatDateTime(reservation.endAt)}</span>
                      </td>
                      <td data-label="Price snapshot">
                        {formatMoney(reservation.estimatedCost)}
                        <span className="table-secondary">
                          {formatMoney(reservation.hourlyRateSnapshot)} per hour
                        </span>
                      </td>
                      <td data-label="Status"><StatusPill status={reservation.status} /></td>
                      <td data-label="Actions">
                        <div className="management-row-actions">
                          {canCancel && !pendingAction && (
                            <Button
                              className="button--secondary button--small"
                              type="button"
                              onClick={() => {
                                setConfirmation({ reservationId: reservation.id, action: 'cancel' });
                                setCancelError('');
                              }}
                            >
                              Cancel reservation
                            </Button>
                          )}
                          {canMarkNoShow && !pendingAction && (
                            <Button
                              className="button--secondary button--small"
                              type="button"
                              onClick={() => {
                                setConfirmation({ reservationId: reservation.id, action: 'no-show' });
                                setCancelError('');
                              }}
                            >
                              Mark no-show
                            </Button>
                          )}
                        </div>
                        {pendingAction && (
                          <div className="confirm-action confirm-action--stacked">
                            <span>
                              {pendingAction === 'cancel'
                                ? 'Cancel this reservation? Café cancellation/refund rules apply.'
                                : 'Mark this reservation as a no-show?'}
                            </span>
                            <Button
                              className={pendingAction === 'cancel'
                                ? 'button--danger button--small'
                                : 'button--secondary button--small'}
                              type="button"
                              disabled={busyAction === reservation.id}
                              onClick={() => handleReservationAction(reservation, pendingAction)}
                            >
                              {busyAction === reservation.id
                                ? 'Saving…'
                                : pendingAction === 'cancel' ? 'Confirm cancel' : 'Confirm no-show'}
                            </Button>
                            <Button
                              className="button--secondary button--small"
                              type="button"
                              disabled={busyAction === reservation.id}
                              onClick={() => setConfirmation(null)}
                            >
                              Keep status
                            </Button>
                          </div>
                        )}
                        {!canCancel && !canMarkNoShow && !pendingAction && (
                          <span className="muted-copy">No action available</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
