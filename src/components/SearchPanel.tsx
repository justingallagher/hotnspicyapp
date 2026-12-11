import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { createLocationSearch } from '../lib/search';
import type { SearchLookupResult } from '../types/contracts';

interface SearchPanelProps {
  onSearchStart: () => void;
  onLocate: () => void;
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
  onSearchStart,
  onLocate,
  onSelectMatch,
  statusMessage,
  locationSupported
}: SearchPanelProps) {
  const inputId = useId();
  const listId = `${inputId}-towns`;
  const [searchLocation] = useState(createLocationSearch);
  const [query, setQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [options, setOptions] = useState<SearchLookupResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchRequestId = useRef(0);
  const input = useRef<HTMLInputElement | null>(null);
  const activeOption = useRef<HTMLLIElement | null>(null);
  const isExpanded = options.length > 0;

  useEffect(() => {
    if (!showSuggestions) {
      return;
    }

    let canceled = false;
    const timer = window.setTimeout(() => {
      void searchLocation(query, 'suggest').then((results) => {
        if (!canceled) {
          setOptions(results);
        }
      }).catch(() => {
        // A failed suggestion request can be retried by submitting the search.
      });
    }, 120);

    return () => {
      canceled = true;
      window.clearTimeout(timer);
    };
  }, [query, showSuggestions, searchLocation]);

  useEffect(() => {
    activeOption.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  useEffect(() => {
    if (isExpanded && !showSuggestions) {
      input.current?.focus();
    }
  }, [isExpanded, showSuggestions]);

  function closeSuggestions() {
    setShowSuggestions(false);
    setOptions([]);
    setActiveIndex(-1);
  }

  function resetSearch() {
    searchRequestId.current += 1;
    setIsSearching(false);
    setSearchError(null);
    closeSuggestions();
  }

  function chooseSuggestion(match: SearchLookupResult) {
    resetSearch();
    setQuery(match.inputValue ?? match.label);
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestId = ++searchRequestId.current;
    closeSuggestions();
    setIsSearching(true);
    setSearchError(null);
    onSearchStart();

    try {
      const matches = await searchLocation(query);
      if (requestId !== searchRequestId.current) {
        return;
      }

      if (matches.length === 1) {
        onSelectMatch(matches[0]);
      } else if (matches.length > 1) {
        setOptions(matches);
      } else {
        setSearchError('No match found. Try a geographic ZIP code or Town, State.');
      }
    } catch {
      if (requestId === searchRequestId.current) {
        setSearchError('Unable to load the location index. Try searching again.');
      }
    } finally {
      if (requestId === searchRequestId.current) {
        setIsSearching(false);
      }
    }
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
              resetSearch();
              setShowSuggestions(true);
              setQuery(event.target.value);
            }}
            onFocus={() => setShowSuggestions(!isExpanded && !isSearching)}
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
            onClick={() => {
              resetSearch();
              onLocate();
            }}
            disabled={!locationSupported}
          >
            Use My Location
          </button>
        </div>
      </form>

      <p className="status-copy" role="status">
        {isSearching ? 'Searching for your location.' : searchError ?? statusMessage}
      </p>
    </section>
  );
}
