import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/Button.jsx';
import CategoryImage from '../../components/CategoryImage.jsx';
import CategoryDescription from '../../components/CategoryDescription.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import LoadingState from '../../components/LoadingState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import { getCategories, getStations } from '../../services/operationsService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';
import { formatMoney } from '../../utils/dashboardFormatters.js';

export default function FacilitiesPage() {
  const [categories, setCategories] = useState(null);
  const [stations, setStations] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setCategories(null);
    setStations(null);
    setError('');
    Promise.all([getCategories(), getStations()])
      .then(([categoryList, stationList]) => {
        if (!active) return;
        setCategories(categoryList);
        setStations(stationList);
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError));
      });
    return () => { active = false; };
  }, [reloadKey]);

  const activeCategories = useMemo(
    () => (categories || []).filter((category) => category.isActive),
    [categories],
  );

  if (error) {
    return (
      <ErrorState
        inline
        title="Facilities are unavailable"
        message={error}
        actionLabel="Try again"
        onAction={() => setReloadKey((key) => key + 1)}
      />
    );
  }
  if (!categories || !stations) return <LoadingState inline label="Loading facilities" />;

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Explore PlaySphere"
        title="Facilities"
        description="Review active station categories, current availability, and the published hourly rates."
        actions={(
          <>
            <Button
              className="button--secondary"
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={!stations}
            >
              Refresh
            </Button>
            <Link className="button" to="/customer/reservations">Start a reservation</Link>
          </>
        )}
      />
      {activeCategories.length === 0 ? (
        <div className="empty-state">
          <h2>No facilities are currently listed</h2>
          <p>Active station categories will appear here when available.</p>
        </div>
      ) : (
        <div className="facility-list facility-list--page">
          {activeCategories.map((category) => {
            const categoryStations = stations.filter(
              (station) => station.categoryId === category.id && station.status !== 'INACTIVE',
            );
            const available = categoryStations.filter((station) => station.status === 'AVAILABLE').length;
            return (
              <section className="management-card" key={category.id}>
                <div className="management-card__heading">
                  <div className="facility-card-heading">
                    <CategoryImage category={category} />
                    <div>
                      <h2>{category.name}</h2>
                      <CategoryDescription description={category.description} />
                      <p>{formatMoney(category.baseHourlyRate)} per hour · {available} available now</p>
                    </div>
                  </div>
                </div>
                {categoryStations.length === 0 ? (
                  <div className="empty-state empty-state--compact">
                    <h3>No active stations</h3>
                    <p>This category has no stations available for booking at this time.</p>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="management-table">
                      <thead>
                        <tr>
                          <th scope="col">Station</th>
                          <th scope="col">Rate</th>
                          <th scope="col">Current status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {categoryStations.map((station) => (
                          <tr key={station.id}>
                            <td data-label="Station">{station.stationNumber}</td>
                            <td data-label="Rate">
                              {formatMoney(station.hourlyRateOverride ?? category.baseHourlyRate)} per hour
                            </td>
                            <td data-label="Current status"><StatusPill status={station.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      <p className="dashboard-note">Availability and rates may change. The backend rechecks availability and snapshots the applicable rate when a hold is created.</p>
    </div>
  );
}
