import { requireOptionalNativeModule } from 'expo';
import { apiClient } from './apiClient';

export interface AddressLocation {
  lat: number;
  lng: number;
}

export interface AddressSuggestion {
  id: string;
  /** One-line address, saved as the household's address when picked. */
  label: string;
  line1: string;
  line2: string;
  /** Missing on Apple Maps suggestions until one is picked; see `resolveAddress`. */
  location: AddressLocation | null;
}

export type AddressSearchResult = { source: 'apple' | 'osm'; suggestions: AddressSuggestion[] };

type NativeAddressSearch = {
  suggest(query: string): Promise<{ id: string; title: string; subtitle: string }[]>;
  resolve(id: string): Promise<AddressLocation & { label: string }>;
};

/** Apple Maps, on iOS builds that include the module (modules/address-search). */
const native = requireOptionalNativeModule<NativeAddressSearch>('AddressSearch');

const searchServer = async (q: string, lang: string, signal?: AbortSignal): Promise<AddressSearchResult> => {
  const response = await apiClient.instance.get('/geo/address-search', { params: { q, lang }, signal });
  const rows: (Omit<AddressSuggestion, 'location'> & AddressLocation)[] = response.data?.results ?? [];
  return {
    source: 'osm',
    suggestions: rows.map(({ lat, lng, ...row }) => ({ ...row, location: { lat, lng } })),
  };
};

export const geoApi = {
  /** Address suggestions from Apple Maps, or OpenStreetMap via the backend. Needs at least 3 characters. */
  searchAddress: async (q: string, lang: string, signal?: AbortSignal): Promise<AddressSearchResult> => {
    if (native) {
      try {
        const rows = await native.suggest(q);
        if (rows.length > 0 || signal?.aborted) {
          return {
            source: 'apple',
            suggestions: rows.map((row) => ({
              id: row.id,
              label: [row.title, row.subtitle].filter(Boolean).join(', '),
              line1: row.title,
              line2: row.subtitle,
              location: null,
            })),
          };
        }
      } catch {
        if (signal?.aborted) return { source: 'apple', suggestions: [] };
      }
    }
    return searchServer(q, lang, signal);
  },

  /** The full address and place of a picked suggestion. */
  resolveAddress: async (s: AddressSuggestion): Promise<{ label: string; location: AddressLocation }> => {
    if (s.location) return { label: s.label, location: s.location };
    if (!native) throw new Error('Address search unavailable');
    const { lat, lng, label } = await native.resolve(s.id);
    return { label: label.replace(/\s+/g, ' ').trim() || s.label, location: { lat, lng } };
  },
};
