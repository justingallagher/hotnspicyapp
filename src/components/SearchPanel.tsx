import { FormEvent } from 'react';
import type { SearchLookupResult } from '../types/contracts';

interface SearchPanelProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: () => void;
  onLocate: () => void;
  matches: SearchLookupResult[];
  onSelectMatch: (match: SearchLookupResult) => void;
  statusMessage: string;
  locationSupported: boolean;
}

export default function SearchPanel({
  query,
  onQueryChange,
  onSubmit,
  onLocate,
  matches,
  onSelectMatch,
  statusMessage,
  locationSupported
}: SearchPanelProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <section className="panel search-panel">
      <div className="eyebrow">Find Near You</div>
      <h2>Location</h2>
      <p className="lede">
        Browse the McDonald&apos;s locations that currently appear to have a Hot &apos;n Spicy McChicken.
      </p>

      <form className="search-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>ZIP code or City, State</span>
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="60607 or Chicago, IL"
            aria-label="ZIP code or City, State"
          />
        </label>

        <div className="search-actions">
          <button className="primary-button" type="submit">
            Search Area
          </button>
          <button
            className="ghost-button"
            type="button"
            onClick={onLocate}
            disabled={!locationSupported}
          >
            Use My Location
          </button>
        </div>
      </form>

      {matches.length > 0 ? (
        <label className="field">
          <span>Choose a matching town</span>
          <select defaultValue="" onChange={(event) => onSelectMatch(matches[Number(event.target.value)])}>
            <option value="" disabled>Select a town</option>
            {matches.map((match, index) => (
              <option key={`${match.label}-${match.lat}-${match.lng}`} value={index}>
                {matches.some((other) => other !== match && other.label === match.label)
                  ? `${match.label} (${match.lat.toFixed(4)}, ${match.lng.toFixed(4)})`
                  : match.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="status-copy" role="status">{statusMessage}</p>
      )}
    </section>
  );
}
