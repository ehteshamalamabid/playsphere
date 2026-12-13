import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand.jsx';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';

function validateCredentials(email, password) {
  const errors = {};
  const normalizedEmail = email.trim();

  if (!normalizedEmail || normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    errors.email = 'Enter a valid email address.';
  }
  if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  } else if (new TextEncoder().encode(password).length > 72) {
    errors.password = 'Password cannot exceed 72 UTF-8 bytes.';
  }
  return errors;
}

export default function LoginPage() {
  const { status, login, isSubmitting } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [requestError, setRequestError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const registrationCreated = location.state?.registrationCreated;

  if (status === 'loading') return <LoadingState label="Checking your session" />;
  if (status === 'authenticated') return <Navigate to="/app" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    const errors = validateCredentials(email, password);
    setFieldErrors(errors);
    setRequestError('');
    if (Object.keys(errors).length > 0) return;

    try {
      await login({ email: email.trim().toLowerCase(), password });
      const returnPath = location.state?.from?.pathname;
      navigate(returnPath && returnPath !== '/login' ? returnPath : '/app', { replace: true });
    } catch (error) {
      setRequestError(error.message);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <div className="auth-intro">
          <Brand />
          <p className="auth-kicker">Gaming café operations</p>
          <h1>Everything in its place.</h1>
          <p className="auth-description">
            A clear workspace for the people who keep the café running.
          </p>
        </div>
        <div className="auth-form-panel">
          <div className="auth-heading">
            <p className="eyebrow">Welcome back</p>
            <h2 id="login-title">Sign in to PlaySphere</h2>
            <p>Use your café account to continue.</p>
          </div>
          <form className="login-form" onSubmit={handleSubmit} noValidate>
            {registrationCreated && (
              <div className="notice notice--success" role="status">
                Account created. Sign in to continue.
              </div>
            )}
            {requestError && (
              <div className="notice notice--error" role="alert">{requestError}</div>
            )}
            <FormField
              id="email"
              label="Email address"
              type="email"
              name="email"
              autoComplete="username"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={fieldErrors.email}
            />
            <FormField
              id="password"
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={fieldErrors.password}
            />
            <Button className="button--full" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <p className="auth-footnote">
            Owner and employee accounts are provided by your café administrator.
          </p>
          <p className="auth-links">
            Need a customer account? <Link to="/register">Create account</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
