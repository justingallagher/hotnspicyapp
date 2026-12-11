import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type { Coordinate } from './types/contracts';

vi.mock('./components/MapView', () => ({
  default: ({ center, referenceLocation }: { center: Coordinate; referenceLocation: Coordinate | null }) => (
    <div data-testid="map-view" data-lat={center.lat} data-lng={center.lng} data-reference-lat={referenceLocation?.lat}>Map</div>
  )
}));

const availabilityDataset = {
  version: '1',
  generatedAt: '2026-04-18T00:00:00.000Z',
  item: {
    name: "Hot 'n Spicy McChicken",
    normalizedName: 'hot n spicy mcchicken',
    targetProductCodes: ['12345']
  },
  coverage: {
    country: 'US',
    description: 'Sample coverage'
  },
  storeCount: 1,
  stores: [
    {
      storeId: '1001',
      name: "McDonald's #1001",
      address: '110 N Carpenter St',
      city: 'Chicago',
      state: 'IL',
      postalCode: '60607',
      lat: 41.8846,
      lng: -87.6536,
      hasItem: true,
      lastCheckedAt: '2026-04-18T00:00:00.000Z',
      sourceMethod: 'sample'
    }
  ]
};

const zips = { '60607': [41.878, -87.63], '68746': [42.80964, -98.43744] };
const places = {
  states: { IL: 'Illinois', MA: 'Massachusetts', NE: 'Nebraska' },
  places: [
    ['Monowi', 'NE', 'Boyd', 42.82861, -98.3298],
    ['Springfield', 'IL', 'Sangamon', 39.7817, -89.6501],
    ['Springfield', 'MA', 'Hampden', 42.1015, -72.5898]
  ]
};

describe('App', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        const payload = url.includes('hot-n-spicy')
          ? availabilityDataset
          : url.endsWith('us-zcta.v1.json') ? zips : places;

        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(payload)
        });
      })
    );

    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (_success: PositionCallback, error: PositionErrorCallback) => {
          error({
            code: 1,
            message: 'denied',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3
          } as GeolocationPositionError);
        }
      }
    });
  });

  it('renders the loaded dataset and manual search fallback', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Hot 'n Spicy Finder")).toBeInTheDocument();
    });

    expect(screen.getByText(/Location access was denied/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ZIP code or City, State/i)).toBeInTheDocument();
    expect(screen.getByText(/1 locations in stock/i)).toBeInTheDocument();
    expect(screen.getByTestId('map-view')).toHaveAttribute('data-lat', '41.883671');
    expect(screen.getByTestId('map-view')).toHaveAttribute('data-lng', '-87.653809');
  });

  it('tracks the reference from a search or shared location independently of store selection', async () => {
    const user = userEvent.setup();
    const getCurrentPosition = vi.fn<(success: PositionCallback) => void>();
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    const position = { coords: { latitude: 41.9, longitude: -87.7 } } as GeolocationPosition;

    render(<App />);
    const map = await screen.findByTestId('map-view');
    expect(map).not.toHaveAttribute('data-reference-lat');

    await user.type(screen.getByLabelText(/ZIP code or City, State/i), '60607');
    await user.click(screen.getByRole('button', { name: 'Search Area' }));
    expect(map).toHaveAttribute('data-reference-lat', '41.878');
    expect(screen.getByText('1.3 mi')).toBeInTheDocument();

    act(() => getCurrentPosition.mock.calls[0][0](position));
    expect(map).toHaveAttribute('data-reference-lat', '41.878');

    await user.click(screen.getByRole('button', { name: /McDonald's #1001/ }));
    expect(map).toHaveAttribute('data-lat', '41.8846');
    expect(map).toHaveAttribute('data-lng', '-87.6536');
    expect(map).toHaveAttribute('data-reference-lat', '41.878');
    expect(screen.getByText('1.3 mi')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Use My Location' }));
    act(() => getCurrentPosition.mock.calls[1][0](position));
    expect(map).toHaveAttribute('data-reference-lat', '41.9');
    expect(map).toHaveAttribute('data-lat', '41.9');
    expect(screen.getByText('2.6 mi')).toBeInTheDocument();
  });

  it('sets the blue-dot reference and mileage for ZIPs and towns with no cached store', async () => {
    const user = userEvent.setup();
    render(<App />);
    const map = await screen.findByTestId('map-view');
    const input = screen.getByLabelText(/ZIP code or City, State/i);
    const submit = screen.getByRole('button', { name: 'Search Area' });

    await user.type(input, '68746');
    await user.click(submit);
    expect(await screen.findByText('554 mi')).toBeInTheDocument();
    expect(map).toHaveAttribute('data-reference-lat', '42.80964');

    await user.clear(input);
    await user.type(input, 'Monowi, NE');
    await user.click(submit);
    expect(await screen.findByText('549 mi')).toBeInTheDocument();
    expect(map).toHaveAttribute('data-reference-lat', '42.82861');

    await user.clear(input);
    await user.type(input, 'Springfield');
    await user.click(submit);
    expect(await screen.findByRole('option', { name: 'Springfield, MA (Hampden)' })).toBeInTheDocument();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(input).toHaveFocus();
    await user.keyboard('{ArrowUp}{Enter}');
    expect(await screen.findByText('773 mi')).toBeInTheDocument();
    expect(map).toHaveAttribute('data-reference-lat', '42.1015');
  });

  it('offers town suggestions and lets a keyboard or pointer selection set the reference', async () => {
    const user = userEvent.setup();
    render(<App />);
    const map = await screen.findByTestId('map-view');
    const input = screen.getByRole('combobox', { name: /ZIP code or City, State/i });

    await user.type(input, 'Mon');
    expect(await screen.findByRole('option', { name: 'Monowi, NE' })).toBeInTheDocument();
    expect(map).not.toHaveAttribute('data-reference-lat');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(input).toHaveValue('Monowi, NE');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(map).toHaveAttribute('data-reference-lat', '42.82861');
    expect(screen.getByText('549 mi')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'Spri, Ma');
    const springfield = await screen.findByRole('option', { name: 'Springfield, MA' });
    expect(screen.queryByRole('option', { name: /Springfield, IL/ })).not.toBeInTheDocument();
    await user.click(springfield);
    expect(input).toHaveValue('Springfield, MA');
    expect(map).toHaveAttribute('data-reference-lat', '42.1015');
    expect(screen.getByText('773 mi')).toBeInTheDocument();
  });

  it('ignores a submitted ZIP lookup when the user has started a different search', async () => {
    const user = userEvent.setup();
    render(<App />);
    const map = await screen.findByTestId('map-view');
    const input = screen.getByRole('combobox', { name: /ZIP code or City, State/i });
    let finishZipFetch!: (response: Response) => void;
    const pendingZip = new Promise<Response>((resolve) => {
      finishZipFetch = resolve;
    });
    vi.mocked(fetch).mockReturnValueOnce(pendingZip);

    await user.type(input, '68746');
    await user.click(screen.getByRole('button', { name: 'Search Area' }));
    expect(screen.getByRole('status')).toHaveTextContent('Searching for your location.');

    await user.clear(input);
    await user.type(input, 'Mon');
    await act(async () => finishZipFetch(new Response(JSON.stringify(zips))));
    expect(map).not.toHaveAttribute('data-reference-lat');

    await user.click(await screen.findByRole('option', { name: 'Monowi, NE' }));
    expect(map).toHaveAttribute('data-reference-lat', '42.82861');
  });
});
