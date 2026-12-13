import { useRef, useState } from 'react';
import Button from './Button.jsx';
import FeedbackMessage from './FeedbackMessage.jsx';
import FormField from './FormField.jsx';
import { searchCustomers } from '../services/operationsService.js';
import { getApiErrorMessage } from '../utils/apiErrors.js';

export default function CustomerSearch({
  mode = 'all',
  label = 'Search customers',
  helperText = 'Search registered customers by email or contact number; guests by name or contact number.',
  allowInactive = false,
  selectionDisabled = false,
  onSelect,
  selectedId = '',
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const requestId = useRef(0);
  const searching = useRef(false);

  async function handleSearch(event) {
    event.preventDefault();
    if (searching.current || query.trim().length < 2) return;
    searching.current = true;
    const currentRequestId = ++requestId.current;
    setLoading(true);
    setError('');
    setSearched(true);
    try {
      const nextResults = await searchCustomers(query.trim(), mode);
      if (currentRequestId === requestId.current) setResults(nextResults);
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setResults([]);
        setError(getApiErrorMessage(requestError));
      }
    } finally {
      searching.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="customer-search" role="search">
      <div className="management-form">
        <p className="muted-copy">{helperText}</p>
        <div className="management-form-grid customer-search__controls">
          <FormField
            id="customer-search-query"
            label={label}
            value={query}
            onChange={(event) => {
              requestId.current += 1;
              setQuery(event.target.value);
              setResults([]);
              setSearched(false);
              setError('');
              onSelect?.(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleSearch(event);
            }}
            maxLength={100}
            minLength={2}
            required
          />
          <Button
            type="button"
            className="button--secondary"
            disabled={loading || query.trim().length < 2}
            onClick={handleSearch}
          >
            {loading ? 'Searching…' : 'Search'}
          </Button>
        </div>
      </div>
      {loading && <p className="muted-copy" role="status">Searching customers and guests…</p>}
      <FeedbackMessage message={error} />
      {searched && !loading && !error && results.length === 0 && (
        <p className="empty-state empty-state--compact" role="status">No matching customers or guests were found.</p>
      )}
      {results.length > 0 && (
        <div className="customer-search__results" role="list" aria-label={`${results.length} customer search results`}>
          {results.map((customer) => {
            const identifyingInfo = customer.type === 'registered'
              ? [customer.email, customer.contactNumber].filter(Boolean).join(' · ')
              : customer.contactNumber || 'No contact number on file';
            const isSelected = selectedId === customer.id;
            const inactive = customer.type === 'registered' &&
              customer.status !== 'ACTIVE' &&
              !allowInactive;
            return (
              <div role="listitem" key={`${customer.type}:${customer.id}`}>
                <button
                  className={`customer-search__result${isSelected ? ' customer-search__result--selected' : ''}`}
                  type="button"
                  disabled={inactive || selectionDisabled}
                  onClick={() => onSelect(customer)}
                  aria-pressed={isSelected}
                >
                  <span className="customer-search__result-name">
                    {customer.name}
                    <span className="status-pill">
                      {customer.type === 'guest'
                        ? 'Guest'
                        : inactive
                          ? 'Inactive · cannot book'
                          : customer.status}
                    </span>
                  </span>
                  <span className="muted-copy">{identifyingInfo}</span>
                  {customer.type === 'registered' && customer.eligibleReservations?.length > 0 && (
                    <span className="muted-copy">
                      {customer.eligibleReservations.length} eligible reservation{customer.eligibleReservations.length === 1 ? '' : 's'}
                    </span>
                  )}
                </button>
                {customer.eligibleReservations?.map((reservation) => (
                  <p className="muted-copy" key={`reservation:${reservation.id}`}>
                    Eligible reservation: {reservation.station?.stationNumber || reservation.stationId}
                    {' · '}{reservation.categoryNameSnapshot || reservation.station?.category?.name || 'Category'}
                    {' · '}{new Date(reservation.startAt).toLocaleString()}
                    {' · '}{reservation.status}
                    {reservation.outstanding !== undefined && ` · Balance ${reservation.outstanding} BDT`}
                  </p>
                ))}
                {customer.relevantSessions?.map((session) => (
                  <p className="muted-copy" key={`session:${session.id}`}>
                    {session.status} session: {session.station?.stationNumber || session.stationId}
                    {' · '}{session.categoryNameSnapshot || session.station?.category?.name || 'Category'}
                    {' · '}{new Date(session.startAt).toLocaleString()}
                    {session.outstanding !== undefined && ` · Balance ${session.outstanding} BDT`}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
