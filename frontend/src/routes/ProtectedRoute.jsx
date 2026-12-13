import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.jsx';
import LoadingState from '../components/LoadingState.jsx';
import ErrorState from '../components/ErrorState.jsx';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { status, user, error, retryAuthentication } = useAuth();
  const location = useLocation();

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
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}
