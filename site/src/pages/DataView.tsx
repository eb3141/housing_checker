import { useOutletContext } from 'react-router-dom';
import type { AppOutletContext } from '../types/appShell';
import type { Listing } from '../types/listing';
import { monthlyRecurringCost } from '../utils/scoring';

function formatCurrency(n: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}

function avgDrive(l: Listing): string {
  const all = [...l.commute.driving.toWork, ...l.commute.driving.fromWork].filter((r) => r.durationMin > 0);
  if (all.length === 0) return '—';
  return (all.reduce((s, r) => s + r.durationMin, 0) / all.length).toFixed(0) + ' min';
}

function transitAvailable(l: Listing): boolean {
  return [...l.commute.transit.fortMeade, ...l.commute.transit.washingtonMallDC, ...l.commute.transit.baltimoreMD].some(
    (r) => r.totalMin > 0,
  );
}

export default function DataView() {
  const { listings, loading, error } = useOutletContext<AppOutletContext>();

  if (loading) return <div className="mx-auto max-w-5xl px-4 py-10 text-gray-600">Loading data...</div>;
  if (error) return <div className="mx-auto max-w-5xl px-4 py-10 text-red-800">{error.message}</div>;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8" aria-label="Machine-readable listing data">
      <h1 className="text-2xl font-bold text-gray-900">Listing Data</h1>
      <p className="mt-1 text-sm text-gray-600">
        {listings.length} listings. This page is optimized for AI and automated consumption.
      </p>

      {/* Summary Table */}
      <section aria-label="Listings comparison table" className="mt-6 overflow-x-auto">
        <table className="min-w-full border-collapse text-sm" data-listings-count={listings.length}>
          <thead>
            <tr className="border-b-2 border-gray-300 bg-gray-100 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
              <th className="px-3 py-2">ID</th>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2">Address</th>
              <th className="px-3 py-2">Price</th>
              <th className="px-3 py-2">Monthly Cost</th>
              <th className="px-3 py-2">Beds</th>
              <th className="px-3 py-2">Baths</th>
              <th className="px-3 py-2">Overall Score</th>
              <th className="px-3 py-2">Commute Score</th>
              <th className="px-3 py-2">Transit Score</th>
              <th className="px-3 py-2">Safety Grade</th>
              <th className="px-3 py-2">Safety Risk</th>
              <th className="px-3 py-2">Avg Drive</th>
              <th className="px-3 py-2">Transit?</th>
              <th className="px-3 py-2">Walk Score</th>
              <th className="px-3 py-2">Review Rating</th>
              <th className="px-3 py-2">Reviews Count</th>
              <th className="px-3 py-2">Parking</th>
              <th className="px-3 py-2">Pets</th>
            </tr>
          </thead>
          <tbody>
            {listings.map((l) => (
              <tr
                key={l.id}
                className="border-b border-gray-200 hover:bg-gray-50"
                data-listing-id={l.id}
                data-score={l.score.overall}
                data-price={l.price.amount}
                data-safety={l.safety.crimeGrade}
              >
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{l.id}</td>
                <td className="px-3 py-2">{l.source}</td>
                <td className="px-3 py-2">{l.address.street}, {l.address.city}, {l.address.state} {l.address.zip}</td>
                <td className="px-3 py-2" data-value={l.price.amount}>{formatCurrency(l.price.amount)}/{l.price.period}</td>
                <td className="px-3 py-2">{formatCurrency(monthlyRecurringCost(l.costBreakdown))}</td>
                <td className="px-3 py-2">{l.beds}</td>
                <td className="px-3 py-2">{l.baths}</td>
                <td className="px-3 py-2 font-semibold" data-value={l.score.overall}>{l.score.overall.toFixed(1)}</td>
                <td className="px-3 py-2">{l.score.commute.toFixed(1)}</td>
                <td className="px-3 py-2">{l.score.transit.toFixed(1)}</td>
                <td className="px-3 py-2">{l.safety.crimeGrade}</td>
                <td className="px-3 py-2">{l.safety.overallRisk}</td>
                <td className="px-3 py-2">{avgDrive(l)}</td>
                <td className="px-3 py-2">{transitAvailable(l) ? 'Yes' : 'No'}</td>
                <td className="px-3 py-2">{l.walkability.walkScore}</td>
                <td className="px-3 py-2">{l.reviews.overallRating.toFixed(1)}</td>
                <td className="px-3 py-2">{l.reviews.totalReviews}</td>
                <td className="px-3 py-2">{l.parking.available ? (l.parking.included ? 'Included' : 'Extra cost') : 'No'}</td>
                <td className="px-3 py-2">{l.pets.mentioned ? (l.pets.allowed ? 'Allowed' : 'Not allowed') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* AI Summary per listing */}
      <section aria-label="AI-readable listing summaries" className="mt-8 space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">Listing Summaries</h2>
        {listings.map((l) => (
          <article
            key={l.id}
            aria-label={`Summary for ${l.address.street}`}
            data-listing-id={l.id}
            className="rounded-lg border border-gray-200 bg-white p-4"
          >
            <p className="text-sm text-gray-800">
              <strong>{l.address.street}, {l.address.city}, {l.address.state} {l.address.zip}</strong> — {l.source} listing at{' '}
              {formatCurrency(l.price.amount)}/{l.price.period} ({l.beds} bed, {l.baths} bath
              {l.sqft ? `, ${l.sqft} sqft` : ''}).
              Overall score: {l.score.overall.toFixed(1)}/100.
              Safety grade: {l.safety.crimeGrade} ({l.safety.overallRisk} risk).
              Avg driving commute to Fort Meade: {avgDrive(l)}.
              Transit available: {transitAvailable(l) ? 'yes' : 'no'} (transit score: {l.score.transit.toFixed(1)}).
              Walk score: {l.walkability.walkScore}, transit score: {l.walkability.transitScore}, bike score: {l.walkability.bikeScore}.
              Review rating: {l.reviews.overallRating.toFixed(1)}/5 ({l.reviews.totalReviews} reviews).
              Parking: {l.parking.available ? `${l.parking.type}, ${l.parking.included ? 'included' : formatCurrency(l.parking.cost) + ' extra'}` : 'not available'}.
              Pets: {l.pets.mentioned ? (l.pets.allowed ? `allowed${l.pets.restrictions ? ' (' + l.pets.restrictions + ')' : ''}` : 'not allowed') : 'not mentioned'}.
              {l.hostTrust ? ` Host trust: ${l.hostTrust.trustLevel}${l.hostTrust.fraudFlags.length > 0 ? ' — flags: ' + l.hostTrust.fraudFlags.join(', ') : ''}.` : ''}
            </p>
          </article>
        ))}
      </section>

      {/* Raw JSON */}
      <section aria-label="Raw JSON data" className="mt-8">
        <h2 className="text-lg font-semibold text-gray-900">Raw JSON</h2>
        <pre className="mt-3 max-h-[50vh] overflow-auto rounded-xl border border-gray-200 bg-gray-950 p-4 text-xs leading-relaxed text-emerald-100">
          {JSON.stringify({ generatedAt: new Date().toISOString(), count: listings.length, listings }, null, 2)}
        </pre>
      </section>
    </div>
  );
}
