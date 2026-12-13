import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.jsx';

const roleLandingPaths = {
  OWNER: '/owner',
  EMPLOYEE: '/employee',
  CUSTOMER: '/customer',
};

export default function RoleRedirect() {
  const { user } = useAuth();
  return <Navigate to={roleLandingPaths[user.role] || '/unauthorized'} replace />;
}
