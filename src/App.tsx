import { useCallback, useEffect, useRef, useState } from 'react';
import MapView from './components/MapView';
import ResultsList from './components/ResultsList';
import SearchPanel from './components/SearchPanel';
import { fetchAvailabilityDataset, fetchSearchIndex } from './lib/data';
import { lookupSearchTarget } from './lib/search';
import type {
  Coordinate,
  HotSpicyAvailabilityDatasetV1,
  SearchIndexV1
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
  const [searchIndex, setSearchIndex] = useState<SearchIndexV1 | null>(null);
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
    Promise.all([fetchAvailabilityDataset(), fetchSearchIndex()])
      .then(([availability, index]) => {
        setDataset(availability);
        setSearchIndex(index);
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

  function handleSearchSubmit() {
    if (!searchIndex) {
      return;
    }

    const result = lookupSearchTarget(query, searchIndex);

    if (!result) {
      setLocationError('That ZIP or City, State is not present in the current offline search index.');
      return;
    }

    locationRequestId.current += 1;
    setIsLocating(false);
    setReference(result);
    setStoreFocus(null);
    setLocationError(null);
  }

  function handleLocate() {
    if (!locationSupported) {
      return;
    }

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
          <p className="lede">Loading the latest location cache and offline search index.</p>
        </section>
      </main>
    );
  }

  if (status === 'error' || !dataset || !searchIndex) {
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

  const statusMessage = locationStatusCopy(isLocating, locationError, reference?.label ?? null);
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
            onQueryChange={setQuery}
            onSubmit={handleSearchSubmit}
            onLocate={handleLocate}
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
