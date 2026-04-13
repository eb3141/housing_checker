import { Link } from 'react-router-dom';
import type { Listing, ListingSource } from '../types/listing';
import { FraudWarning } from './FraudWarning';
import { ParkingBadge } from './ParkingBadge';
import { PetBadge } from './PetBadge';
import { SafetyBadge } from './SafetyBadge';
import { ScoreBadge } from './ScoreBadge';
import { StarRating } from './StarRating';

export interface ListingCardProps {
  listing: Listing;
  isBestPick?: boolean;
  isSelected?: boolean;
  onToggleCompare?: () => void;
}

function sourceLabel(source: ListingSource): string {
  if (source === 'airbnb') return 'Airbnb';
  if (source === 'zillow') return 'Zillow';
  return 'Other';
}

function sourceBadgeClass(source: ListingSource): string {
  if (source === 'airbnb') return 'bg-rose-600 text-white';
  if (source === 'zillow') return 'bg-sky-600 text-white';
  return 'bg-gray-700 text-white';
}

function formatPrice(amount: number, period: Listing['price']['period']): string {
  const cur = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(
    amount,
  );
  if (period === 'month') return `${cur}/mo`;
  if (period === 'week') return `${cur}/wk`;
  return `${cur}/night`;
}

export function ListingCard({ listing, isBestPick, isSelected, onToggleCompare }: ListingCardProps) {
  const img = listing.images[0];
  const flags = listing.hostTrust?.fraudFlags ?? [];
  const trustLevel = listing.hostTrust?.trustLevel ?? 'established';
  const showFraudStrip = flags.length > 0 || trustLevel === 'use_caution';

  return (
    <article className="relative overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md">
      <Link
        to={`/listing/${listing.id}`}
        className="absolute inset-0 z-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        aria-label={`View listing: ${listing.address.street}`}
      >
        <span className="sr-only">Open listing details</span>
      </Link>

      {isBestPick ? (
        <div className="pointer-events-none absolute left-0 top-0 z-20 w-40 -translate-x-10 translate-y-4 rotate-[-40deg] bg-gradient-to-r from-emerald-500 to-teal-500 py-1 text-center text-xs font-bold uppercase tracking-wide text-white shadow">
          Best pick
        </div>
      ) : null}

      <div className="pointer-events-none relative z-10">
        <div className="relative aspect-[16/10] w-full bg-gray-100">
          {img ? (
            <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-indigo-200 via-sky-200 to-cyan-200" />
          )}
          <span
            className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold shadow ${sourceBadgeClass(listing.source)}`}
          >
            {sourceLabel(listing.source)}
          </span>
        </div>

        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-2xl font-bold tracking-tight text-gray-900">
                {formatPrice(listing.price.amount, listing.price.period)}
              </div>
              <div className="mt-1 truncate text-sm text-gray-700">{listing.address.street}</div>
              <div className="truncate text-xs text-gray-500">
                {listing.address.city}, {listing.address.state} {listing.address.zip}
              </div>
            </div>
          </div>

          <div className="text-sm text-gray-700">
            {listing.beds} bd · {listing.baths} ba
            {listing.sqft ? ` · ${listing.sqft.toLocaleString()} sqft` : ''}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ScoreBadge score={listing.score.overall} size="sm" />
            <div className="origin-left scale-90">
              <SafetyBadge risk={listing.safety.overallRisk} grade={listing.safety.crimeGrade} />
            </div>
            <div className="origin-left scale-90">
              <StarRating rating={listing.reviews.overallRating} />
            </div>
            <div className="min-w-0 max-w-[200px]">
              <ParkingBadge parking={listing.parking} />
            </div>
          </div>

          <PetBadge pets={listing.pets} />

          {showFraudStrip ? <FraudWarning flags={flags} trustLevel={trustLevel} compact /> : null}
        </div>
      </div>

      {onToggleCompare ? (
        <div className="absolute bottom-3 right-3 z-20 rounded-md bg-white/90 p-1 shadow ring-1 ring-black/10 backdrop-blur">
          <label
            className="flex cursor-pointer items-center gap-2 px-2 py-1 text-xs font-medium text-gray-800"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleCompare();
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(isSelected)}
              readOnly
              tabIndex={-1}
              className="pointer-events-none h-4 w-4 rounded border-gray-300 text-indigo-600"
            />
            Compare
          </label>
        </div>
      ) : null}
    </article>
  );
}
