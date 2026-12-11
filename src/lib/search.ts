import { fetchUsPlaces, fetchUsZips } from './data';
import type { SearchLookupResult, UsPlaces, UsZips } from '../types/contracts';

function normalizeName(value: string) {
  return value.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function findZipTarget(zip: string, index: UsZips): SearchLookupResult[] {
  const point = index[zip];
  return point ? [{ kind: 'postalCode', label: `ZIP ${zip}`, lat: point[0], lng: point[1] }] : [];
}

export function findPlaceTargets(query: string, index: UsPlaces): SearchLookupResult[] {
  const [town, region = '', stateName = ''] = query.split(',').map(normalizeName);
  const state = stateName || region;
  const county = stateName ? region : '';
  const matches = index.places.filter(([name, code, countyName]) => (
    normalizeName(name) === town
    && (!state || normalizeName(code) === state || normalizeName(index.states[code]) === state)
    && (!county || normalizeName(countyName) === county || normalizeName(`${countyName} County`) === county)
  ));

  return matches.map(([name, code, countyName, lat, lng]) => ({
    kind: 'city',
    label: matches.length > 1 && countyName ? `${name}, ${code} (${countyName})` : `${name}, ${code}`,
    lat,
    lng
  }));
}

export function createLocationSearch() {
  const placeIndexes = new Map<string, Promise<UsPlaces>>();
  let zipIndex: Promise<UsZips> | undefined;

  return async (query: string): Promise<SearchLookupResult[]> => {
    const zip = query.trim().match(/^(\d{5})(?:-\d{4})?$/)?.[1];
    if (zip) {
      zipIndex ??= fetchUsZips().catch((error) => {
        zipIndex = undefined;
        throw error;
      });
      return findZipTarget(zip, await zipIndex);
    }

    const initial = normalizeName(query.split(',')[0])[0];
    if (!initial) {
      return [];
    }
    const shard = /^[a-z]$/.test(initial) ? initial : 'other';
    let index = placeIndexes.get(shard);
    if (!index) {
      index = fetchUsPlaces(shard).catch((error) => {
        placeIndexes.delete(shard);
        throw error;
      });
      placeIndexes.set(shard, index);
    }
    return findPlaceTargets(query, await index);
  };
}
