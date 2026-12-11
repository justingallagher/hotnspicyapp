import { useCallback, useEffect, useRef, useState } from 'react';
import MapView from './components/MapView';
import ResultsList from './components/ResultsList';
import SearchPanel from './components/SearchPanel';
import { fetchAvailabilityDataset } from './lib/data';
import { createLocationSearch } from './lib/search';
import type {
  Coordinate,
  HotSpicyAvailabilityDatasetV1,
  SearchLookupResult
} from './types/contracts';

const DEFAULT_CENTER: Coordinate = {
  lat: 41.883671,
  lng: -87.653809
};

function locationStatusCopy(
  isLoading: boolean,
  locationError: string | null,
  referenceLabel: string | null
) {
  if (isLoading) {
    return 'Trying to center the map on your current location.';
  }

  if (locationError) {
    return locationError;
  }

  if (referenceLabel) {
    return `Showing results near ${referenceLabel}.`;
  }

  return 'Allow location access for nearby results, or search by ZIP / City, State.';
}

export default function App() {
  const [dataset, setDataset] = useState<HotSpicyAvailabilityDatasetV1 | null>(null);
  const [searchLocation] = useState(createLocationSearch);
  const [searchMatches, setSearchMatches] = useState<SearchLookupResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(true);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [reference, setReference] = useState<(Coordinate & { label: string }) | null>(null);
  const [storeFocus, setStoreFocus] = useState<Coordinate | null>(null);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const locationRequestId = useRef(0);

  const locationSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator;

  useEffect(() => {
    fetchAvailabilityDataset()
      .then((availability) => {
        setDataset(availability);
        setSelectedStoreId(availability.stores[0]?.storeId ?? null);
        setStatus('ready');
      })
      .catch((loadError) => {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load site data.');
        setStatus('error');
      });
  }, []);

  const locate = useCallback((failureMessage: string, options?: PositionOptions) => {
    const requestId = ++locationRequestId.current;
    setIsLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (requestId !== locationRequestId.current) {
          return;
        }
        const coordinates = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
        setReference({ ...coordinates, label: 'your current location' });
        setStoreFocus(null);
        setIsLocating(false);
      },
      () => {
        if (requestId === locationRequestId.current) {
          setLocationError(failureMessage);
          setIsLocating(false);
        }
      },
      options
    );
  }, []);

  useEffect(() => {
    if (!locationSupported) {
      setIsLocating(false);
      setLocationError('Location access is not available in this browser. Search by ZIP or City, State.');
      return;
    }

    locate('Location access was denied. Search by ZIP or City, State to re-center the map.', {
      enableHighAccuracy: true,
      maximumAge: 60_000,
      timeout: 8_000
    });
  }, [locationSupported, locate]);

  const stores = dataset?.stores ?? [];

  function applySearchMatch(result: SearchLookupResult) {
    setReference(result);
    setStoreFocus(null);
    setLocationError(null);
    setSearchMatches([]);
  }

  function handleSelectMatch(result: SearchLookupResult) {
    locationRequestId.current += 1;
    setIsLocating(false);
    setIsSearching(false);
    setQuery(result.inputValue ?? result.label);
    applySearchMatch(result);
  }

  async function handleSearchSubmit() {
    const requestId = ++locationRequestId.current;
    setIsLocating(false);
    setIsSearching(true);
    setLocationError(null);
    setSearchMatches([]);

    try {
      const matches = await searchLocation(query);
      if (requestId !== locationRequestId.current) {
        return;
      }

      if (matches.length === 1) {
        applySearchMatch(matches[0]);
      } else if (matches.length > 1) {
        setSearchMatches(matches);
      } else {
        setLocationError('No match found. Try a geographic ZIP code or Town, State.');
      }
    } catch {
      if (requestId === locationRequestId.current) {
        setLocationError('Unable to load the location index. Try searching again.');
      }
    } finally {
      if (requestId === locationRequestId.current) {
        setIsSearching(false);
      }
    }
  }

  function handleLocate() {
    if (!locationSupported) {
      return;
    }

    setIsSearching(false);
    setSearchMatches([]);
    locate('Unable to get your location right now. Try again or search manually.');
  }

  const handleSelectStore = useCallback((storeId: string) => {
    setSelectedStoreId(storeId);
    const store = stores.find((candidate) => candidate.storeId === storeId);
    if (store) {
      setStoreFocus({ lat: store.lat, lng: store.lng });
    }
  }, [stores]);

  if (status === 'loading') {
    return (
      <main className="shell">
        <section className="hero panel">
          <div className="eyebrow">Loading</div>
          <h1>Hot &apos;n Spicy Finder</h1>
          <p className="lede">Loading the latest store locations.</p>
        </section>
      </main>
    );
  }

  if (status === 'error' || !dataset) {
    return (
      <main className="shell">
        <section className="hero panel">
          <div className="eyebrow">Data Error</div>
          <h1>Hot &apos;n Spicy Finder</h1>
          <p className="lede">{error ?? 'The app could not load its cached data.'}</p>
        </section>
      </main>
    );
  }

  const statusMessage = isSearching
    ? 'Searching for your location.'
    : locationStatusCopy(isLocating, locationError, reference?.label ?? null);
  const generatedDate = new Date(dataset.generatedAt).toLocaleString();

  return (
    <main className="shell">
      <section className="hero panel">
        <div className="eyebrow">Updated Daily</div>
        <h1>Hot &apos;n Spicy Finder</h1>
        <p className="lede">
          {dataset.storeCount} U.S. McDonald&apos;s locations currently appear to have this item in stock.
        </p>

        <div className="hero-meta">
          <span>Last Updated {generatedDate}</span>
          <span>{dataset.coverage.description}</span>
        </div>
      </section>

      <section className="content-grid">
        <div className="sidebar">
          <SearchPanel
            query={query}
            onQueryChange={(value) => {
              setQuery(value);
              setSearchMatches([]);
            }}
            onSubmit={handleSearchSubmit}
            onLocate={handleLocate}
            matches={searchMatches}
            onDismissMatches={() => setSearchMatches([])}
            suggestTowns={searchLocation}
            onSelectMatch={handleSelectMatch}
            statusMessage={statusMessage}
            locationSupported={locationSupported}
          />
          <ResultsList
            stores={stores}
            origin={reference}
            selectedStoreId={selectedStoreId}
            onSelectStore={handleSelectStore}
          />
        </div>

        <div className="map-column">
          <MapView
            center={storeFocus ?? reference ?? DEFAULT_CENTER}
            referenceLocation={reference}
            stores={stores}
            selectedStoreId={selectedStoreId}
            onSelectStore={handleSelectStore}
          />
        </div>
      </section>
    </main>
  );
}
