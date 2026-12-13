import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Brand from '../components/Brand.jsx';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { registerCustomer } from '../services/authService.js';
import { getApiErrorMessage } from '../utils/apiErrors.js';

function validateRegistration(name, email, password, passwordConfirmation) {
  const errors = {};
  const trimmedName = name.trim();

  if (trimmedName.length < 1 || trimmedName.length > 100) {
    errors.name = 'Name must be between 1 and 100 characters.';
  }
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    errors.email = 'Enter a valid email address.';
  }
  if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  } else if (new TextEncoder().encode(password).length > 72) {
    errors.password = 'Password cannot exceed 72 UTF-8 bytes.';
  }
  if (passwordConfirmation !== password) {
    errors.passwordConfirmation = 'Passwords do not match.';
  }

  return errors;
}

export default function RegisterPage() {
  const { status } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [requestError, setRequestError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();

  if (status === 'loading') return <LoadingState label="Checking your session" />;
  if (status === 'authenticated') return <Navigate to="/app" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    const errors = validateRegistration(name, email, password, passwordConfirmation);
    setFieldErrors(errors);
    setRequestError('');
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      await registerCustomer({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        ...(contactNumber.trim() ? { contactNumber: contactNumber.trim() } : {}),
        password,
      });
      navigate('/login', {
        replace: true,
        state: { registrationCreated: true },
      });
    } catch (error) {
      setRequestError(getApiErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="register-title">
        <div className="auth-intro">
          <Brand />
          <p className="auth-kicker">Customer account</p>
          <h1>Make room for your next session.</h1>
          <p className="auth-description">
            Create an account to manage your PlaySphere bookings.
          </p>
        </div>
        <div className="auth-form-panel">
          <div className="auth-heading">
            <p className="eyebrow">Get started</p>
            <h2 id="register-title">Create your account</h2>
            <p>Register as a PlaySphere customer.</p>
          </div>
          <form className="login-form" onSubmit={handleSubmit} noValidate>
            {requestError && (
              <div className="notice notice--error" role="alert">{requestError}</div>
            )}
            <FormField
              id="name"
              label="Full name"
              type="text"
              name="name"
              autoComplete="name"
              maxLength={100}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              error={fieldErrors.name}
            />
            <FormField
              id="email"
              label="Email address"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={fieldErrors.email}
            />
            <FormField
              id="contact-number"
              label="Contact number (optional)"
              type="tel"
              name="contactNumber"
              autoComplete="tel"
              maxLength={24}
              value={contactNumber}
              onChange={(event) => setContactNumber(event.target.value)}
            />
            <FormField
              id="password"
              label="Password"
              type="password"
              name="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={fieldErrors.password}
            />
            <FormField
              id="password-confirmation"
              label="Confirm password"
              type="password"
              name="passwordConfirmation"
              autoComplete="new-password"
              required
              value={passwordConfirmation}
              onChange={(event) => setPasswordConfirmation(event.target.value)}
              error={fieldErrors.passwordConfirmation}
            />
            <Button className="button--full" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </Button>
          </form>
          <p className="auth-links">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
