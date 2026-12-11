import { fetchUsPlaces, fetchUsZips } from './data';
import type { SearchLookupResult, UsPlaces, UsZips } from '../types/contracts';

function normalizeName(value: string) {
  return value.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function findZipTarget(zip: string, index: UsZips): SearchLookupResult[] {
  const point = index[zip];
  return point ? [{ kind: 'postalCode', label: `ZIP ${zip}`, lat: point[0], lng: point[1] }] : [];
}

function matchPlaces(town: string, state: string, county: string, index: UsPlaces, suggest: boolean): SearchLookupResult[] {
  const useStatePrefix = suggest && !Object.hasOwn(index.states, state.toUpperCase());
  const exactMatches: UsPlaces['places'] = [];
  const prefixMatches: UsPlaces['places'] = [];
  for (const place of index.places) {
    const [name, code, countyName] = place;
    const normalizedName = normalizeName(name);
    if (normalizedName !== town && (!suggest || !normalizedName.startsWith(town))) {
      continue;
    }
    const normalizedState = normalizeName(index.states[code]);
    if (state && normalizeName(code) !== state && normalizedState !== state
      && (!useStatePrefix || !normalizedState.startsWith(state))) {
      continue;
    }
    if (county && normalizeName(countyName) !== county && normalizeName(`${countyName} County`) !== county) {
      continue;
    }
    (normalizedName === town ? exactMatches : prefixMatches).push(place);
  }

  const matches = suggest ? [...exactMatches, ...prefixMatches].slice(0, 8) : exactMatches;
  return matches.map((place) => {
    const [name, code, countyName, lat, lng] = place;
    const sameTown = matches.some((other) => other !== place && other[0] === name);
    const sameState = sameTown && matches.some((other) => other !== place && other[0] === name && other[1] === code);
    return {
      kind: 'city',
      label: sameTown && countyName ? `${name}, ${code} (${countyName})` : `${name}, ${code}`,
      inputValue: sameState && countyName ? `${name}, ${countyName}, ${code}` : `${name}, ${code}`,
      lat,
      lng
    };
  });
}

export function findPlaceTargets(query: string, index: UsPlaces, suggest = false): SearchLookupResult[] {
  const [town, region = '', stateName = ''] = query.split(',').map(normalizeName);
  const direct = matchPlaces(town, stateName || region, stateName ? region : '', index, suggest);
  if (direct.length > 0 || query.includes(',')) {
    return direct;
  }

  // Keep multiword town names intact unless a trailing state makes a valid match.
  const words = query.trim().split(/\s+/);
  for (let split = 1; split < words.length; split += 1) {
    const state = normalizeName(words.slice(split).join(' '));
    const isState = Object.hasOwn(index.states, state.toUpperCase())
      || Object.values(index.states).some((name) => normalizeName(name) === state);
    if (isState) {
      const matches = matchPlaces(normalizeName(words.slice(0, split).join(' ')), state, '', index, suggest);
      if (matches.length > 0) {
        return matches;
      }
    }
  }

  return [];
}

export function createLocationSearch() {
  const placeIndexes = new Map<string, Promise<UsPlaces>>();
  let zipIndex: Promise<UsZips> | undefined;

  return async (query: string, mode?: 'suggest'): Promise<SearchLookupResult[]> => {
    const suggest = mode === 'suggest';
    const town = normalizeName(query.split(',')[0]);
    if (suggest && (town.length < 2 || !/\p{L}/u.test(town))) {
      return [];
    }
    const zip = query.trim().match(/^(\d{5})(?:-\d{4})?$/)?.[1];
    if (zip) {
      zipIndex ??= fetchUsZips().catch((error) => {
        zipIndex = undefined;
        throw error;
      });
      return findZipTarget(zip, await zipIndex);
    }

    const initial = town[0];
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
    return findPlaceTargets(query, await index, suggest);
  };
}
