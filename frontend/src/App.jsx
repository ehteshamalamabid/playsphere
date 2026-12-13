import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './layouts/AppShell.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import UnauthorizedPage from './pages/UnauthorizedPage.jsx';
import ProtectedRoute from './routes/ProtectedRoute.jsx';
import RoleRedirect from './routes/RoleRedirect.jsx';
import { useAuth } from './contexts/AuthContext.jsx';
import LoadingState from './components/LoadingState.jsx';
import ErrorState from './components/ErrorState.jsx';
import EmployeesPage from './pages/owner/EmployeesPage.jsx';
import CategoriesPage from './pages/owner/CategoriesPage.jsx';
import StationsPage from './pages/owner/StationsPage.jsx';
import ReservationsPage from './pages/owner/ReservationsPage.jsx';
import ReportsPage from './pages/owner/ReportsPage.jsx';
import EmployeeStationsPage from './pages/employee/StationsPage.jsx';
import GamingSessionsPage from './pages/operations/GamingSessionsPage.jsx';
import StaffPaymentsPage from './pages/operations/PaymentsPage.jsx';
import CustomerFacilitiesPage from './pages/customer/FacilitiesPage.jsx';
import CustomerReservationsPage from './pages/customer/ReservationsPage.jsx';
import CustomerPaymentsPage from './pages/customer/PaymentsPage.jsx';
import PublicHomePage from './pages/PublicHomePage.jsx';
import PublicBookingPage from './pages/PublicBookingPage.jsx';
import BusinessHoursPage from './pages/owner/BusinessHoursPage.jsx';
import CompletedSessionsPage from './pages/operations/CompletedSessionsPage.jsx';

function HomeRoute() {
  const { status, error, retryAuthentication } = useAuth();

  if (status === 'loading') return <LoadingState label="Checking your session" />;
  if (status === 'error') {
    return (
      <ErrorState
        title="We couldn't verify your session"
        message={error}
        actionLabel="Try again"
        onAction={retryAuthentication}
      />
    );
  }
  if (status === 'authenticated') return <RoleRedirect />;
  return <PublicHomePage />;
}

function RoleWorkspace({ role }) {
  return (
    <ProtectedRoute allowedRoles={[role]}>
      <AppShell />
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/book" element={<PublicBookingPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      <Route path="/app" element={<HomeRoute />} />
      <Route path="/owner" element={<RoleWorkspace role="OWNER" />}>
        <Route index element={<DashboardPage role="OWNER" />} />
        <Route path="employees" element={<EmployeesPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="stations" element={<StationsPage />} />
        <Route path="reservations" element={<ReservationsPage />} />
        <Route path="sessions" element={<GamingSessionsPage role="OWNER" />} />
        <Route path="completed-sessions" element={<CompletedSessionsPage role="OWNER" />} />
        <Route path="payments" element={<StaffPaymentsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="business-hours" element={<BusinessHoursPage />} />
      </Route>
      <Route path="/employee" element={<RoleWorkspace role="EMPLOYEE" />}>
        <Route index element={<DashboardPage role="EMPLOYEE" />} />
        <Route path="stations" element={<EmployeeStationsPage />} />
        <Route path="reservations" element={<ReservationsPage role="EMPLOYEE" />} />
        <Route path="sessions" element={<GamingSessionsPage role="EMPLOYEE" />} />
        <Route path="completed-sessions" element={<CompletedSessionsPage role="EMPLOYEE" />} />
        <Route path="payments" element={<StaffPaymentsPage />} />
      </Route>
      <Route path="/customer" element={<RoleWorkspace role="CUSTOMER" />}>
        <Route index element={<DashboardPage role="CUSTOMER" />} />
        <Route path="facilities" element={<CustomerFacilitiesPage />} />
        <Route path="reservations" element={<CustomerReservationsPage />} />
        <Route path="payments" element={<CustomerPaymentsPage />} />
      </Route>
      <Route
        path="/profile"
        element={(
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        )}
      >
        <Route index element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
