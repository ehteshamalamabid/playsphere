export default function FeedbackMessage({ message, type = 'error' }) {
  if (!message) return null;
  return (
    <div className={`notice notice--${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {message}
    </div>
  );
}
