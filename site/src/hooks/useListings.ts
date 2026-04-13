import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Listing, ListingSource } from '../types/listing';

const LISTINGS_BASE = `${import.meta.env.BASE_URL}data/listings/`;

export type ListingsSortKey =
  | 'scrapedAt'
  | 'price'
  | 'beds'
  | 'baths'
  | 'overall'
  | 'commute'
  | 'transit'
  | 'cost'
  | 'amenities'
  | 'safety'
  | 'reviews';

export type SortDirection = 'asc' | 'desc';

export interface ListingsFilterOptions {
  sources?: ListingSource[];
  minBeds?: number;
  maxBeds?: number;
  minBaths?: number;
  maxMonthlyCost?: number;
  query?: string;
}

function parseIndexFilenames(data: unknown): string[] {
  if (Array.isArray(data)) {
    return data.filter((x): x is string => typeof x === 'string' && x.length > 0);
  }
  if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>;
    for (const key of ['files', 'listings', 'items']) {
      const v = o[key];
      if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string' && x.length > 0);
    }
  }
  return [];
}

function monthlyCost(listing: Listing): number {
  const c = listing.costBreakdown;
  return c.rent + c.utilities + c.parking + c.petRent;
}

function listingTextBlob(l: Listing): string {
  return [l.address.street, l.address.city, l.address.state, l.address.zip, l.description].join(' ').toLowerCase();
}

export function filterListings(listings: Listing[], filters: ListingsFilterOptions): Listing[] {
  const q = filters.query?.trim().toLowerCase();
  return listings.filter((l) => {
    if (filters.sources?.length && !filters.sources.includes(l.source)) return false;
    if (filters.minBeds !== undefined && l.beds < filters.minBeds) return false;
    if (filters.maxBeds !== undefined && l.beds > filters.maxBeds) return false;
    if (filters.minBaths !== undefined && l.baths < filters.minBaths) return false;
    if (filters.maxMonthlyCost !== undefined && monthlyCost(l) > filters.maxMonthlyCost) return false;
    if (q && !listingTextBlob(l).includes(q)) return false;
    return true;
  });
}

function sortValue(listing: Listing, key: ListingsSortKey): number | string {
  switch (key) {
    case 'scrapedAt':
      return listing.scrapedAt;
    case 'price':
      return listing.price.amount;
    case 'beds':
      return listing.beds;
    case 'baths':
      return listing.baths;
    case 'overall':
      return listing.score.overall;
    case 'commute':
      return listing.score.commute;
    case 'transit':
      return listing.score.transit;
    case 'cost':
      return listing.score.cost;
    case 'amenities':
      return listing.score.amenities;
    case 'safety':
      return listing.score.safety;
    case 'reviews':
      return listing.score.reviews;
    default:
      return 0;
  }
}

export function sortListings(
  listings: Listing[],
  key: ListingsSortKey,
  direction: SortDirection = 'desc',
): Listing[] {
  const mul = direction === 'asc' ? 1 : -1;
  return [...listings].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (typeof va === 'string' && typeof vb === 'string') {
      return va.localeCompare(vb) * mul;
    }
    return ((va as number) - (vb as number)) * mul;
  });
}

export interface UseListingsResult {
  listings: Listing[];
  loading: boolean;
  error: Error | null;
  refetch: () => void;
  filterListings: (filters: ListingsFilterOptions) => Listing[];
  sortListings: (listings: Listing[], key: ListingsSortKey, direction?: SortDirection) => Listing[];
}

export function useListings(): UseListingsResult {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const refetch = useCallback(() => setReloadToken((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const run = async () => {
      try {
        const indexRes = await fetch(`${LISTINGS_BASE}index.json`);
        if (!indexRes.ok) throw new Error(`Failed to load listings index (${indexRes.status})`);
        const indexJson: unknown = await indexRes.json();
        const names = parseIndexFilenames(indexJson);
        if (names.length === 0) {
          if (!cancelled) setListings([]);
          return;
        }

        const results = await Promise.all(
          names.map(async (name) => {
            const url = name.includes('/')
              ? `${import.meta.env.BASE_URL}${name.replace(/^\//, '')}`
              : `${LISTINGS_BASE}${name}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`Failed to load ${name} (${res.status})`);
            return res.json() as Promise<Listing>;
          }),
        );

        if (!cancelled) setListings(results);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const filterFn = useCallback((filters: ListingsFilterOptions) => filterListings(listings, filters), [listings]);

  const sortFn = useCallback(
    (input: Listing[], key: ListingsSortKey, direction: SortDirection = 'desc') => sortListings(input, key, direction),
    [],
  );

  return useMemo(
    () => ({
      listings,
      loading,
      error,
      refetch,
      filterListings: filterFn,
      sortListings: sortFn,
    }),
    [listings, loading, error, refetch, filterFn, sortFn],
  );
}
