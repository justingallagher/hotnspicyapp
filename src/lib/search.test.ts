import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UsPlaces } from '../types/contracts';
import { createLocationSearch, findPlaceTargets, findZipTarget } from './search';

const places: UsPlaces = {
  states: { IL: 'Illinois', MA: 'Massachusetts', NE: 'Nebraska', NH: 'New Hampshire' },
  places: [
    ['Amherst', 'NH', 'Hillsborough', 42.8615, -71.6253],
    ['New Boston', 'NH', 'Hillsborough', 42.9762, -71.6933],
    ['Monowi', 'NE', 'Boyd', 42.82861, -98.3298],
    ['Springfield', 'IL', 'Sangamon', 39.7817, -89.6501],
    ['Springfield', 'MA', 'Hampden', 42.1015, -72.5898]
  ]
};

describe('nationwide search', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses Census coordinates and retains leading ZIP zeros', () => {
    const zips = { '02108': [42.3551, -71.06574] as [number, number] };
    expect(findZipTarget('02108', zips)).toEqual([
      { kind: 'postalCode', label: 'ZIP 02108', lat: 42.3551, lng: -71.06574 }
    ]);
    expect(findZipTarget('00000', zips)).toEqual([]);
  });

  it('finds USGS towns by name and accepts a state or county qualifier', () => {
    expect(findPlaceTargets('Monowi, Nebraska', places)).toEqual([
      { kind: 'city', label: 'Monowi, NE', inputValue: 'Monowi, NE', lat: 42.82861, lng: -98.3298 }
    ]);
    expect(findPlaceTargets('Springfield, Sangamon County, IL', places)).toHaveLength(1);
    expect(findPlaceTargets('Springfield', places).map((place) => place.label)).toEqual([
      'Springfield, IL (Sangamon)', 'Springfield, MA (Hampden)'
    ]);
    expect(findPlaceTargets('Springfield, NE', places)).toEqual([]);
  });

  it('loads only the needed static file and reuses it for ZIP+4 and town searches', async () => {
    const fetchMock = vi.fn((url: string) => Promise.resolve({
      ok: true,
      json: async () => url.endsWith('us-zcta.v1.json') ? { '02108': [42.3551, -71.06574] } : places
    }));
    vi.stubGlobal('fetch', fetchMock);
    const search = createLocationSearch();

    expect(await search('021', 'suggest')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await search('02108-1234')).toEqual(await search('02108'));
    expect(await search('Mon, Ne', 'suggest')).toMatchObject([{ label: 'Monowi, NE' }]);
    expect(await search('Monowi')).toHaveLength(1);
    expect(await search('Monowi, NE')).toHaveLength(1);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      expect.stringMatching(/\/data\/us-zcta\.v1\.json$/),
      expect.stringMatching(/\/data\/us-places\.v1\/m\.json$/)
    ]);
  });

  it('accepts state abbreviations and full names without a comma', () => {
    expect(findPlaceTargets('Amherst nh', places)).toEqual(findPlaceTargets('Amherst, NH', places));
    expect(findPlaceTargets('New Boston New Hampshire', places)).toMatchObject([{ label: 'New Boston, NH' }]);
    expect(findPlaceTargets('New Boston', places)).toMatchObject([{ label: 'New Boston, NH' }]);
    expect(findPlaceTargets('Amh nh', places, true)).toMatchObject([{ label: 'Amherst, NH' }]);
    expect(findPlaceTargets('Amherst MA', places)).toEqual([]);
  });
});
