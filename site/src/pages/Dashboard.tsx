import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ListingCard } from '../components/ListingCard';
import type { AppOutletContext } from '../types/appShell';
import type { Listing, ListingSource } from '../types/listing';

type SortOption =
  | 'overall'
  | 'price_asc'
  | 'commute'
  | 'safety'
  | 'reviews'
  | 'transit';

const SORT_LABELS: Record<SortOption, string> = {
  overall: 'Best Overall',
  price_asc: 'Lowest Price',
  commute: 'Shortest Commute',
  safety: 'Safest',
  reviews: 'Best Reviews',
  transit: 'Best Transit',
};

const GRADE_ORDER = ['A', 'B', 'C', 'D', 'F'];

function gradeIndex(grade: string): number {
  const letter = grade.trim().charAt(0).toUpperCase();
  const idx = GRADE_ORDER.indexOf(letter);
  return idx >= 0 ? idx : GRADE_ORDER.length;
}

function avgDrivingToWork(l: Listing): number {
  const durs = l.commute.driving.toWork.map((r) => r.durationMin).filter((m) => m > 0);
  return durs.length > 0 ? durs.reduce((a, b) => a + b, 0) / durs.length : 999;
}

function hasTransit(l: Listing): boolean {
  const t = l.commute.transit;
  return [...t.fortMeade, ...t.washingtonMallDC, ...t.baltimoreMD].some((r) => r.totalMin > 0);
}

export default function Dashboard() {
  const { listings, loading, error, refetch, compare } = useOutletContext<AppOutletContext>();

  const [sourceFilter, setSourceFilter] = useState<ListingSource | 'all'>('all');
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [petFriendly, setPetFriendly] = useState(false);
  const [parkingIncluded, setParkingIncluded] = useState(false);
  const [transitAccessible, setTransitAccessible] = useState(false);
  const [minGrade, setMinGrade] = useState('any');
  const [minRating, setMinRating] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('overall');

  const filtered = useMemo(() => {
    let result = [...listings];

    if (sourceFilter !== 'all') {
      result = result.filter((l) => l.source === sourceFilter);
    }
    if (priceMin) {
      const min = parseFloat(priceMin);
      if (!isNaN(min)) result = result.filter((l) => l.price.amount >= min);
    }
    if (priceMax) {
      const max = parseFloat(priceMax);
      if (!isNaN(max)) result = result.filter((l) => l.price.amount <= max);
    }
    if (petFriendly) {
      result = result.filter((l) => l.pets.mentioned && l.pets.allowed);
    }
    if (parkingIncluded) {
      result = result.filter((l) => l.parking.available && l.parking.included);
    }
    if (transitAccessible) {
      result = result.filter(hasTransit);
    }
    if (minGrade !== 'any') {
      const threshold = gradeIndex(minGrade);
      result = result.filter((l) => gradeIndex(l.safety.crimeGrade) <= threshold);
    }
    if (minRating) {
      const mr = parseFloat(minRating);
      if (!isNaN(mr)) result = result.filter((l) => l.reviews.overallRating >= mr);
    }

    switch (sortBy) {
      case 'overall':
        result.sort((a, b) => b.score.overall - a.score.overall);
        break;
      case 'price_asc':
        result.sort((a, b) => a.price.amount - b.price.amount);
        break;
      case 'commute':
        result.sort((a, b) => avgDrivingToWork(a) - avgDrivingToWork(b));
        break;
      case 'safety':
        result.sort((a, b) => b.score.safety - a.score.safety);
        break;
      case 'reviews':
        result.sort((a, b) => b.reviews.overallRating - a.reviews.overallRating);
        break;
      case 'transit':
        result.sort((a, b) => b.score.transit - a.score.transit);
        break;
    }

    return result;
  }, [listings, sourceFilter, priceMin, priceMax, petFriendly, parkingIncluded, transitAccessible, minGrade, minRating, sortBy]);

  const bestId = useMemo(() => {
    if (filtered.length === 0) return null;
    return [...filtered].sort((a, b) => b.score.overall - a.score.overall)[0]?.id ?? null;
  }, [filtered]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl bg-gray-200" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
          <div className="font-semibold">Could not load listings</div>
          <div className="mt-1 text-sm">{error.message}</div>
          <button
            type="button"
            className="mt-3 rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800"
            onClick={() => refetch()}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const sourceButtons: { value: ListingSource | 'all'; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'airbnb', label: 'AirBnB' },
    { value: 'zillow', label: 'Zillow' },
    { value: 'other', label: 'Other' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Rental Listings</h1>
          <p className="mt-1 text-sm text-gray-600">
            {filtered.length} of {listings.length} listings
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="sticky top-0 z-30 -mx-4 mt-4 border-b border-gray-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1">
            {sourceButtons.map((btn) => (
              <button
                key={btn.value}
                type="button"
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  sourceFilter === btn.value
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
                onClick={() => setSourceFilter(btn.value)}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <input
              type="number"
              placeholder="Min $"
              className="w-20 rounded-md border border-gray-300 px-2 py-1 text-xs"
              value={priceMin}
              onChange={(e) => setPriceMin(e.target.value)}
            />
            <span className="text-xs text-gray-400">–</span>
            <input
              type="number"
              placeholder="Max $"
              className="w-20 rounded-md border border-gray-300 px-2 py-1 text-xs"
              value={priceMax}
              onChange={(e) => setPriceMax(e.target.value)}
            />
          </div>

          <select
            className="rounded-md border border-gray-300 px-2 py-1 text-xs"
            value={minGrade}
            onChange={(e) => setMinGrade(e.target.value)}
          >
            <option value="any">Safety: Any</option>
            <option value="A">A or better</option>
            <option value="B">B or better</option>
            <option value="C">C or better</option>
            <option value="D">D or better</option>
          </select>

          <input
            type="number"
            min="0"
            max="5"
            step="0.5"
            placeholder="Min rating"
            className="w-20 rounded-md border border-gray-300 px-2 py-1 text-xs"
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
          />

          <label className="flex cursor-pointer items-center gap-1 text-xs text-gray-700">
            <input type="checkbox" checked={petFriendly} onChange={(e) => setPetFriendly(e.target.checked)} className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600" />
            Pet Friendly
          </label>
          <label className="flex cursor-pointer items-center gap-1 text-xs text-gray-700">
            <input type="checkbox" checked={parkingIncluded} onChange={(e) => setParkingIncluded(e.target.checked)} className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600" />
            Parking Included
          </label>
          <label className="flex cursor-pointer items-center gap-1 text-xs text-gray-700">
            <input type="checkbox" checked={transitAccessible} onChange={(e) => setTransitAccessible(e.target.checked)} className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600" />
            Transit
          </label>

          <select
            className="ml-auto rounded-md border border-gray-300 px-2 py-1 text-xs font-medium"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
          >
            {Object.entries(SORT_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Listings Grid */}
      {filtered.length === 0 ? (
        <div className="mt-10 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-10 text-center text-gray-600">
          {listings.length === 0
            ? <>No listings found. Add JSON files under <code className="rounded bg-gray-200 px-1">public/data/listings/</code>.</>
            : 'No listings match current filters.'}
        </div>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((l) => (
            <ListingCard
              key={l.id}
              listing={l}
              isBestPick={l.id === bestId}
              isSelected={compare.isSelected(l.id)}
              onToggleCompare={() => compare.toggle(l.id)}
            />
          ))}
        </div>
      )}

      {/* Floating Compare Button */}
      <div
        className={`fixed bottom-6 right-6 z-50 transition-all duration-300 ${
          compare.selectedIds.length > 0
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-4 opacity-0'
        }`}
      >
        <Link
          to="/compare"
          className="flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg hover:bg-indigo-700"
        >
          Compare
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-xs font-bold">
            {compare.selectedIds.length}
          </span>
        </Link>
      </div>
    </div>
  );
}
