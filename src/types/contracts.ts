export interface HotSpicyAvailabilityStore {
  storeId: string;
  name: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  lat: number;
  lng: number;
  hasItem: boolean;
  lastCheckedAt: string;
  sourceMethod: string;
}

export interface HotSpicyAvailabilityDatasetV1 {
  version: '1';
  generatedAt: string;
  item: {
    name: string;
    normalizedName: string;
    targetProductCodes: string[];
  };
  coverage: {
    country: string;
    description: string;
  };
  storeCount: number;
  stores: HotSpicyAvailabilityStore[];
}

export type UsZips = Record<string, [lat: number, lng: number] | undefined>;

export interface UsPlaces {
  states: Record<string, string>;
  places: [name: string, state: string, county: string, lat: number, lng: number][];
}

export interface SearchLookupResult {
  kind: 'postalCode' | 'city';
  label: string;
  inputValue?: string;
  lat: number;
  lng: number;
}

export interface Coordinate {
  lat: number;
  lng: number;
}

