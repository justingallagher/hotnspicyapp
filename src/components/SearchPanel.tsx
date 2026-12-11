import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import type { SearchLookupResult } from '../types/contracts';

interface SearchPanelProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: () => void;
  onLocate: () => void;
  matches: SearchLookupResult[];
  onDismissMatches: () => void;
  suggestTowns: (query: string, mode: 'suggest') => Promise<SearchLookupResult[]>;
  onSelectMatch: (match: SearchLookupResult) => void;
  statusMessage: string;
  locationSupported: boolean;
}

function optionLabel(match: SearchLookupResult, options: SearchLookupResult[]) {
  return options.some((other) => other !== match && other.label === match.label)
    ? `${match.label} (${match.lat.toFixed(4)}, ${match.lng.toFixed(4)})`
    : match.label;
}

export default function SearchPanel({
  query,
  onQueryChange,
  onSubmit,
  onLocate,
  matches,
  onDismissMatches,
  suggestTowns,
  onSelectMatch,
  statusMessage,
  locationSupported
}: SearchPanelProps) {
  const inputId = useId();
  const listId = `${inputId}-towns`;
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchLookupResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const input = useRef<HTMLInputElement | null>(null);
  const activeOption = useRef<HTMLLIElement | null>(null);
  const hasMatches = matches.length > 0;
  const options = hasMatches ? matches : suggestions;
  const isExpanded = hasMatches || (showSuggestions && suggestions.length > 0);

  useEffect(() => {
    if (!showSuggestions) {
      return;
    }

    let canceled = false;
    const timer = window.setTimeout(() => {
      void suggestTowns(query, 'suggest').then((results) => {
        if (!canceled) {
          setSuggestions(results);
        }
      }).catch(() => {
        // A failed suggestion request can be retried by submitting the search.
      });
    }, 120);

    return () => {
      canceled = true;
      window.clearTimeout(timer);
    };
  }, [query, showSuggestions, suggestTowns]);

  useEffect(() => {
    activeOption.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  useEffect(() => {
    if (hasMatches) {
      input.current?.focus();
    }
  }, [hasMatches]);

  function closeSuggestions() {
    setShowSuggestions(false);
    setSuggestions([]);
    setActiveIndex(-1);
    if (hasMatches) {
      onDismissMatches();
    }
  }

  function chooseSuggestion(match: SearchLookupResult) {
    closeSuggestions();
    onSelectMatch(match);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      closeSuggestions();
    } else if (isExpanded && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setActiveIndex((current) => {
        if (event.key === 'ArrowDown') {
          return (current + 1) % options.length;
        }
        return current <= 0 ? options.length - 1 : current - 1;
      });
    } else if (event.key === 'Enter' && isExpanded && activeIndex >= 0) {
      event.preventDefault();
      chooseSuggestion(options[activeIndex]);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    closeSuggestions();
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
        <div className="field location-field">
          <label htmlFor={inputId}><span>ZIP code or City, State</span></label>
          <input
            id={inputId}
            ref={input}
            value={query}
            onChange={(event) => {
              setSuggestions([]);
              setActiveIndex(-1);
              setShowSuggestions(true);
              onQueryChange(event.target.value);
            }}
            onFocus={() => setShowSuggestions(!hasMatches)}
            onBlur={closeSuggestions}
            onKeyDown={handleKeyDown}
            placeholder="60607 or Chicago, IL"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isExpanded}
            aria-controls={isExpanded ? listId : undefined}
            aria-activedescendant={isExpanded && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          />
          {isExpanded && (
            <ul className="town-suggestions" id={listId} role="listbox" aria-label="Town suggestions">
              {options.map((match, index) => (
                <li
                  key={`${match.label}-${match.lat}-${match.lng}`}
                  id={`${listId}-${index}`}
                  ref={activeIndex === index ? activeOption : undefined}
                  role="option"
                  aria-selected={activeIndex === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseSuggestion(match)}
                >
                  {optionLabel(match, options)}
                </li>
              ))}
            </ul>
          )}
        </div>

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

      <p className="status-copy" role="status">{statusMessage}</p>
    </section>
  );
}
