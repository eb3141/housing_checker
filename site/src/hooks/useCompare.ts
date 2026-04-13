import { useCallback, useMemo, useState } from 'react';
import type { Listing } from '../types/listing';

const MAX_COMPARE = 3;

export interface UseCompareResult {
  selectedIds: readonly string[];
  selectedListings: Listing[];
  toggle: (id: string) => void;
  clear: () => void;
  isSelected: (id: string) => boolean;
}

export function useCompare(listings: Listing[]): UseCompareResult {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const listingById = useMemo(() => {
    const m = new Map<string, Listing>();
    for (const l of listings) m.set(l.id, l);
    return m;
  }, [listings]);

  const toggle = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const idx = prev.indexOf(id);
      if (idx >= 0) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, id];
    });
  }, []);

  const clear = useCallback(() => setSelectedIds([]), []);

  const isSelected = useCallback((id: string) => selectedIds.includes(id), [selectedIds]);

  const selectedListings = useMemo(
    () => selectedIds.map((id) => listingById.get(id)).filter((x): x is Listing => Boolean(x)),
    [listingById, selectedIds],
  );

  return useMemo(
    () => ({
      selectedIds,
      selectedListings,
      toggle,
      clear,
      isSelected,
    }),
    [selectedIds, selectedListings, toggle, clear, isSelected],
  );
}
