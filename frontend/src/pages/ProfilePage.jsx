import { useState } from 'react';
import Button from '../components/Button.jsx';
import FeedbackMessage from '../components/FeedbackMessage.jsx';
import FormField from '../components/FormField.jsx';
import PageHeading from '../components/PageHeading.jsx';
import StatusPill from '../components/StatusPill.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { getApiErrorMessage } from '../utils/apiErrors.js';
import { formatDateTime } from '../utils/dashboardFormatters.js';

export default function ProfilePage() {
  const { user, updateOwnAccount } = useAuth();
  const [contactNumber, setContactNumber] = useState(user.contactNumber || '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  async function saveContact(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateOwnAccount({ contactNumber: contactNumber.trim() || null });
      setSuccess('Contact number saved. Staff can now find your account using it.');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page-section" aria-labelledby="profile-title">
      <PageHeading
        id="profile-title"
        eyebrow="Account"
        title="Profile"
        description="Account details from your authenticated PlaySphere profile."
      />
      <div className="profile-card">
        <FeedbackMessage message={error} />
        <FeedbackMessage message={success} type="success" />
        <dl className="profile-details">
          <div>
            <dt>Name</dt>
            <dd>{user.name}</dd>
          </div>
          <div>
            <dt>Email address</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Contact number</dt>
            <dd>{user.contactNumber || 'Not provided'}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{user.role}</dd>
          </div>
          <div>
            <dt>Account status</dt>
            <dd><StatusPill status={user.status} /></dd>
          </div>
          {user.createdAt && (
            <div>
              <dt>Account created</dt>
              <dd>{formatDateTime(user.createdAt)}</dd>
            </div>
          )}
        </dl>
        {user.role === 'CUSTOMER' && (
          <form className="management-form" onSubmit={saveContact}>
            <FormField
              id="profile-contact-number"
              label="Update contact number"
              type="tel"
              autoComplete="tel"
              maxLength={24}
              value={contactNumber}
              onChange={(event) => setContactNumber(event.target.value)}
            />
            <Button type="submit" className="button--secondary" disabled={saving}>
              {saving ? 'Saving…' : 'Save contact number'}
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}
