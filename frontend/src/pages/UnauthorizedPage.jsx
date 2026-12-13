import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.jsx';
import Button from '../components/Button.jsx';

export default function UnauthorizedPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleSignOut() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <main className="state-page">
      <section className="state-content" aria-labelledby="unauthorized-title">
        <p className="eyebrow">Access restricted</p>
        <h1 id="unauthorized-title">This area isn’t available to your account.</h1>
        <p className="state-message">
          Signed in as {user?.role || 'an unrecognized role'}. Your account does not have permission to open this page.
        </p>
        <div className="state-actions">
          <Button type="button" onClick={handleSignOut}>Sign out</Button>
          <Link className="text-link" to="/app">Return to workspace</Link>
        </div>
      </section>
    </main>
  );
}
