import { useEffect, useState } from 'react';
import Button from '../../components/Button.jsx';
import FeedbackMessage from '../../components/FeedbackMessage.jsx';
import LoadingState from '../../components/LoadingState.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import { getBusinessHours, saveBusinessHours } from '../../services/businessHoursService.js';
import { getApiErrorMessage } from '../../utils/apiErrors.js';

export default function BusinessHoursPage() {
  const [hours, setHours] = useState(null);
  const [draft, setDraft] = useState({ opensAt: '', closesAt: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    getBusinessHours()
      .then((result) => {
        if (!active) return;
        setHours(result);
        if (result) setDraft({ opensAt: result.opensAt, closesAt: result.closesAt });
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await saveBusinessHours(draft);
      setHours(saved);
      setDraft({ opensAt: saved.opensAt, closesAt: saved.closesAt });
      setNotice('Business hours saved. New reservations will be validated against this schedule.');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState inline label="Loading business hours" />;

  return (
    <div className="page-stack">
      <PageHeading
        eyebrow="Owner settings"
        title="Business hours"
        description="Set the café's daily opening and closing times. Reservation times use Asia/Dhaka."
      />
      {error && <FeedbackMessage message={error} />}
      {notice && <FeedbackMessage type="success" message={notice} />}
      <section className="management-card" aria-labelledby="hours-current-title">
        <h2 id="hours-current-title">Current schedule</h2>
        {hours
          ? <p>{hours.opensAt}–{hours.closesAt} Asia/Dhaka</p>
          : <p>Business hours have not been configured. Customers cannot create reservation holds until you save them.</p>}
      </section>
      <section className="management-card" aria-labelledby="hours-edit-title">
        <h2 id="hours-edit-title">Edit schedule</h2>
        <form className="management-form" onSubmit={handleSave}>
          <div className="management-form-grid">
            <label className="form-field" htmlFor="business-opens">
              <span className="form-label">Opening time (Asia/Dhaka)</span>
              <input className="input" type="time" id="business-opens" value={draft.opensAt} onChange={(event) => setDraft((current) => ({ ...current, opensAt: event.target.value }))} required />
            </label>
            <label className="form-field" htmlFor="business-closes">
              <span className="form-label">Closing time (Asia/Dhaka)</span>
              <input className="input" type="time" id="business-closes" value={draft.closesAt} onChange={(event) => setDraft((current) => ({ ...current, closesAt: event.target.value }))} required />
            </label>
          </div>
          <p className="muted-copy">Times use 24-hour format; closing must be later than opening.</p>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save business hours'}</Button>
        </form>
      </section>
    </div>
  );
}
