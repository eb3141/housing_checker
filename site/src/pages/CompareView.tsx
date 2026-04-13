import { Link, useOutletContext } from 'react-router-dom';
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { ScoreBadge } from '../components/ScoreBadge';
import { SafetyBadge } from '../components/SafetyBadge';
import { StarRating } from '../components/StarRating';
import { ParkingBadge } from '../components/ParkingBadge';
import { PetBadge } from '../components/PetBadge';
import { TrustBadge } from '../components/TrustBadge';
import type { AppOutletContext } from '../types/appShell';
import type { Listing } from '../types/listing';
import { monthlyRecurringCost } from '../utils/scoring';

const RADAR_COLORS = ['#6366f1', '#f59e0b', '#10b981'];

function avgDriveMin(l: Listing): string {
  const all = [...l.commute.driving.toWork, ...l.commute.driving.fromWork];
  const valid = all.filter((r) => r.durationMin > 0);
  if (valid.length === 0) return '—';
  return (valid.reduce((s, r) => s + r.durationMin, 0) / valid.length).toFixed(0) + ' min';
}

function formatCurrency(n: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}

export default function CompareView() {
  const { compare } = useOutletContext<AppOutletContext>();
  const items = compare.selectedListings;

  const radarData = [
    { category: 'Commute', ...Object.fromEntries(items.map((l, i) => [`v${i}`, l.score.commute])) },
    { category: 'Transit', ...Object.fromEntries(items.map((l, i) => [`v${i}`, l.score.transit])) },
    { category: 'Cost', ...Object.fromEntries(items.map((l, i) => [`v${i}`, l.score.cost])) },
    { category: 'Safety', ...Object.fromEntries(items.map((l, i) => [`v${i}`, l.score.safety])) },
    { category: 'Reviews', ...Object.fromEntries(items.map((l, i) => [`v${i}`, l.score.reviews])) },
    { category: 'Amenities', ...Object.fromEntries(items.map((l, i) => [`v${i}`, l.score.amenities])) },
  ];

  const bestOverall = items.length > 0 ? items.reduce((a, b) => (a.score.overall > b.score.overall ? a : b)) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Compare Listings</h1>
        <div className="flex items-center gap-3">
          {items.length > 0 && (
            <button
              type="button"
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
              onClick={() => compare.clear()}
            >
              Clear All
            </button>
          )}
          <Link to="/" className="text-sm font-medium text-indigo-600 hover:underline">
            Back to Dashboard
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="mt-10 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-10 text-center text-gray-600">
          Select up to 3 listings on the Dashboard to compare them side by side.
        </div>
      ) : (
        <>
          {/* Radar Chart */}
          <div className="mt-8 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Score Comparison</h2>
            <div className="flex flex-wrap items-center gap-4 mb-4">
              {items.map((l, i) => (
                <div key={l.id} className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: RADAR_COLORS[i] }} />
                  <span className="text-sm text-gray-700">{l.address.street || l.id}</span>
                </div>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={350}>
              <RadarChart data={radarData}>
                <PolarGrid />
                <PolarAngleAxis dataKey="category" tick={{ fontSize: 12 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                {items.map((l, i) => (
                  <Radar
                    key={l.id}
                    name={l.address.street || l.id}
                    dataKey={`v${i}`}
                    stroke={RADAR_COLORS[i]}
                    fill={RADAR_COLORS[i]}
                    fillOpacity={0.15}
                    strokeWidth={2}
                  />
                ))}
                <Tooltip />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          {/* Side-by-Side Details */}
          <div className={`mt-8 grid gap-4 ${items.length === 1 ? 'grid-cols-1' : items.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
            {items.map((l) => {
              const isBest = bestOverall?.id === l.id && items.length > 1;
              return (
                <div
                  key={l.id}
                  className={`rounded-xl border bg-white p-5 shadow-sm ${isBest ? 'border-emerald-400 ring-2 ring-emerald-400/30' : 'border-gray-200'}`}
                >
                  {isBest && (
                    <div className="mb-3 inline-block rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-bold text-emerald-700">
                      Best Pick
                    </div>
                  )}

                  <Link to={`/listing/${l.id}`} className="text-lg font-bold text-gray-900 hover:text-indigo-600">
                    {l.address.street}
                  </Link>
                  <div className="mt-0.5 text-sm text-gray-500">
                    {l.address.city}, {l.address.state} {l.address.zip}
                  </div>

                  <div className="mt-4 flex justify-center">
                    <ScoreBadge score={l.score.overall} label="Overall" size="lg" />
                  </div>

                  {/* Key Stats Table */}
                  <table className="mt-5 w-full text-sm">
                    <tbody>
                      <Row label="Price" value={formatCurrency(l.price.amount) + '/' + (l.price.period === 'month' ? 'mo' : l.price.period)} best={items.length > 1 && l.price.amount === Math.min(...items.map((x) => x.price.amount))} />
                      <Row label="Monthly Cost" value={formatCurrency(monthlyRecurringCost(l.costBreakdown))} best={items.length > 1 && monthlyRecurringCost(l.costBreakdown) === Math.min(...items.map((x) => monthlyRecurringCost(x.costBreakdown)))} />
                      <Row label="Beds / Baths" value={`${l.beds} bd · ${l.baths} ba`} />
                      <Row label="Sqft" value={l.sqft ? l.sqft.toLocaleString() : '—'} />
                      <Row label="Avg Drive" value={avgDriveMin(l)} best={items.length > 1 && avgDriveMin(l) === items.map(avgDriveMin).sort()[0]} />
                      <Row label="Commute Score" value={String(l.score.commute)} />
                      <Row label="Transit Score" value={String(l.score.transit)} />
                      <Row label="Safety" value={l.safety.crimeGrade + ' (' + l.safety.overallRisk + ')'} />
                      <Row label="Walk Score" value={String(l.walkability.walkScore)} />
                    </tbody>
                  </table>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <SafetyBadge risk={l.safety.overallRisk} grade={l.safety.crimeGrade} />
                    <StarRating rating={l.reviews.overallRating} />
                  </div>
                  <div className="mt-2">
                    <ParkingBadge parking={l.parking} />
                  </div>
                  <PetBadge pets={l.pets} />
                  {l.hostTrust && (
                    <div className="mt-2">
                      <TrustBadge trustLevel={l.hostTrust.trustLevel} compact />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Row({ label, value, best }: { label: string; value: string; best?: boolean }) {
  return (
    <tr className="border-b border-gray-100 last:border-0">
      <td className="py-1.5 pr-3 text-gray-500">{label}</td>
      <td className={`py-1.5 font-medium ${best ? 'text-emerald-600' : 'text-gray-900'}`}>{value}</td>
    </tr>
  );
}
