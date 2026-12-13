import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/Button.jsx';
import CategoryImage from '../../components/CategoryImage.jsx';
import CategoryDescription from '../../components/CategoryDescription.jsx';
import FormField from '../../components/FormField.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { getCategories, getStations } from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatDateTime, formatMoney } from '../../utils/dashboardFormatters.js';

export default function EmployeeStationsPage() {
  const [stations, setStations] = useState(null);
  const [categories, setCategories] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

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

  const visibleStations = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (stations || []).filter((station) => (
      (!query || station.stationNumber.toLowerCase().includes(query)) &&
      (!categoryFilter || station.categoryId === categoryFilter) &&
      (!statusFilter || (station.operationalStatus || station.status) === statusFilter)
    ));
  }, [stations, search, categoryFilter, statusFilter]);

  if (loadError && !stations) {
    return (
      <ErrorState
        inline
        title="Station availability is unavailable"
        message={loadError}
        actionLabel="Try again"
        onAction={() => setReloadKey((key) => key + 1)}
      />
    );
  }

  return (
    <section className="page-section">
      <PageHeading
        eyebrow="Café operations"
        title="Station availability"
        description="Review current station states and the applicable hourly rate."
        actions={(
          <Button
            className="button--secondary button--small"
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={!stations}
          >
            Refresh
          </Button>
        )}
      />
      {!stations && !loadError && (
        <div className="management-state" role="status">Loading stations…</div>
      )}
      {stations && (
        <section className="management-card" aria-labelledby="operational-stations-title">
          <div className="management-card__heading">
            <div>
              <h2 id="operational-stations-title">Station inventory</h2>
              <p>Station status is read-only here; backend workflows control operational transitions.</p>
            </div>
          </div>
          <div className="management-filters">
            <FormField
              id="employee-station-search"
              label="Search station number"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="form-field">
              <label className="form-label" htmlFor="employee-station-status">Status</label>
              <select
                className="input"
                id="employee-station-status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="">All statuses</option>
                {['AVAILABLE', 'RESERVED', 'IN_USE', 'MAINTENANCE', 'INACTIVE'].map((status) => (
                  <option key={status} value={status}>{status.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="employee-station-category">Category</label>
              <select
                className="input"
                id="employee-station-category"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="">All categories</option>
                {(categories || []).map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </div>
          </div>
          {visibleStations.length === 0 ? (
            <div className="empty-state empty-state--compact">
              <h3>{stations.length ? 'No matching stations' : 'No stations are configured'}</h3>
              <p>{stations.length
                ? 'Adjust the selected filters.'
                : 'Station inventory will appear here when available.'}
              </p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="management-table">
                <thead>
                  <tr>
                    <th scope="col">Station</th>
                    <th scope="col">Category</th>
                    <th scope="col">Hourly rate</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStations.map((station) => (
                    <tr key={station.id}>
                      <td data-label="Station">{station.stationNumber}</td>
                      <td data-label="Category">
                        {station.category ? (
                          <div className="station-category-cell">
                            <CategoryImage category={station.category} compact />
                            <div className="station-category-cell__details">
                              <span>{station.category.name}</span>
                              <CategoryDescription description={station.category.description} />
                            </div>
                          </div>
                        ) : 'Unavailable'}
                      </td>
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
                            {station.upcomingReservation.customerName} · {formatDateTime(station.upcomingReservation.startAt)}
                            – {formatDateTime(station.upcomingReservation.endAt)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
