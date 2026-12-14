import { useCallback, useEffect, useState } from 'react';
import Button from '../components/Button.jsx';
import PageHeading from '../components/PageHeading.jsx';
import CustomerDashboard from '../components/dashboard/CustomerDashboard.jsx';
import StaffDashboard from '../components/dashboard/StaffDashboard.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { fetchDashboardData } from '../services/dashboardService.js';
import { getApiErrorMessage } from '../utils/apiErrors.js';

const dashboardCopy = {
  OWNER: {
    eyebrow: 'Owner workspace',
    title: 'Owner dashboard',
    description: 'A clear overview of stations, reservations, sessions, and payments.',
  },
  EMPLOYEE: {
    eyebrow: 'Café operations',
    title: 'Operations dashboard',
    description: 'Current station availability and activity for the café floor.',
  },
  CUSTOMER: {
    eyebrow: 'Customer workspace',
    title: 'Your PlaySphere',
    description: 'Your reservations, payment activity, and facilities at a glance.',
  },
};

export default function DashboardPage({ role }) {
  const { user } = useAuth();
  const [data, setData] = useState({});
  const [loadError, setLoadError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const copy = dashboardCopy[role];

  useEffect(() => {
    let active = true;
    setIsRefreshing(true);
    setLoadError('');
    setData({});

    fetchDashboardData(
      role,
      (sectionName, section) => {
        if (active) {
          setData((current) => ({ ...current, [sectionName]: section }));
        }
      },
      user.id,
    )
      .catch((error) => {
        if (active) setLoadError(getApiErrorMessage(error));
      })
      .finally(() => {
        if (active) setIsRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [role, refreshKey]);

  const retry = useCallback(() => setRefreshKey((key) => key + 1), []);

  return (
    <section className="page-section" aria-busy={isRefreshing}>
      <PageHeading
        eyebrow={copy.eyebrow}
        title={role === 'CUSTOMER' ? `Welcome, ${user.name}` : copy.title}
        description={copy.description}
        actions={(
          <Button
            className="button--secondary button--small"
            type="button"
            onClick={retry}
            disabled={isRefreshing}
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
        )}
      />

      {loadError ? (
        <div className="dashboard-error" role="alert">
          <p>Dashboard data could not be loaded: {loadError}</p>
          <Button type="button" onClick={retry}>Try again</Button>
        </div>
      ) : role === 'CUSTOMER' ? (
        <CustomerDashboard user={user} data={data} />
      ) : (
        <StaffDashboard role={role} data={data} />
      )}
    </section>
  );
}
