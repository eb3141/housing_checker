import { useEffect, useState, useMemo, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

import type {
  Listing,
  TransitRoute,
  TransitStep,
  NearbyPlace,
  CrimeIncident,
} from '../types/listing';
import { ScoreBadge } from '../components/ScoreBadge';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const FORT_MEADE = { lat: 39.1086, lng: -76.7275 };
const LISTINGS_BASE = `${import.meta.env.BASE_URL}data/listings/`;

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/* ------------------------------------------------------------------ */
/*  CollapsibleSection                                                 */
/* ------------------------------------------------------------------ */

function CollapsibleSection({
  title,
  defaultOpen = true,
  children,
  'aria-label': ariaLabel,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section
      aria-label={ariaLabel ?? title}
      className="rounded-xl border border-gray-200 bg-white shadow-sm"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        <svg
          className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && <div className="px-5 pb-5">{children}</div>}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Tiny helpers                                                       */
/* ------------------------------------------------------------------ */

function fmt$(n: number) {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

function timeBadgeColor(min: number) {
  if (min < 25) return 'bg-green-100 text-green-800';
  if (min <= 45) return 'bg-yellow-100 text-yellow-800';
  return 'bg-red-100 text-red-800';
}

function stars(rating: number) {
  const full = Math.floor(rating);
  const half = rating - full >= 0.25;
  return (
    <span className="inline-flex items-center gap-0.5 text-yellow-500" aria-label={`${rating} stars`}>
      {'★'.repeat(full)}
      {half && '½'}
      {'☆'.repeat(5 - full - (half ? 1 : 0))}
    </span>
  );
}

function crimeColor(type: string) {
  const t = type.toLowerCase();
  if (t.includes('theft') || t.includes('burglary')) return '#eab308';
  if (t.includes('assault')) return '#ef4444';
  if (t.includes('vandalism')) return '#f97316';
  return '#6b7280';
}

function gradeColor(grade: string) {
  const g = grade.trim().toUpperCase();
  if (g.startsWith('A')) return 'bg-green-500';
  if (g.startsWith('B')) return 'bg-lime-500';
  if (g.startsWith('C')) return 'bg-yellow-500';
  if (g.startsWith('D')) return 'bg-orange-500';
  return 'bg-red-500';
}

function modeIcon(mode: TransitStep['mode']) {
  switch (mode) {
    case 'walk':
      return '🚶';
    case 'bus':
      return '🚌';
    case 'train':
      return '🚆';
    case 'subway':
      return '🚇';
    case 'tram':
      return '🚊';
    case 'ferry':
      return '⛴️';
  }
}

function modeBorder(mode: TransitStep['mode']) {
  if (mode === 'walk') return 'border-l-2 border-dashed border-gray-400';
  if (mode === 'bus') return 'border-l-2 border-solid border-blue-500';
  return 'border-l-2 border-solid border-orange-500';
}

/* ------------------------------------------------------------------ */
/*  Sub-sections                                                       */
/* ------------------------------------------------------------------ */

function ImageGallery({ images }: { images: string[] }) {
  const [active, setActive] = useState(0);
  if (images.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-purple-500 text-white sm:h-80">
        <span className="text-xl font-medium">No images available</span>
      </div>
    );
  }
  return (
    <div>
      <img
        src={images[active]}
        alt="Listing hero"
        className="h-64 w-full rounded-lg object-cover sm:h-80"
      />
      {images.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {images.slice(0, 5).map((src, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActive(i)}
              className={`h-16 w-20 shrink-0 overflow-hidden rounded-md border-2 ${
                i === active ? 'border-indigo-500' : 'border-transparent'
              }`}
            >
              <img src={src} alt={`Thumbnail ${i + 1}`} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function OverviewSection({ listing }: { listing: Listing }) {
  const addr = listing.address;
  return (
    <CollapsibleSection title="Overview">
      <ImageGallery images={listing.images} />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-indigo-100 px-3 py-0.5 text-xs font-medium uppercase tracking-wide text-indigo-700">
          {listing.source}
        </span>
        <a
          href={listing.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-indigo-600 underline hover:text-indigo-800"
        >
          View original listing ↗
        </a>
      </div>

      <h3 className="mt-3 text-xl font-bold text-gray-900">
        {addr.street}, {addr.city}, {addr.state} {addr.zip}
      </h3>

      <div className="mt-3 flex flex-wrap gap-4 text-sm text-gray-600">
        <span className="flex items-center gap-1 font-medium">
          🛏 {listing.beds} bed{listing.beds !== 1 ? 's' : ''}
        </span>
        <span className="flex items-center gap-1 font-medium">
          🛁 {listing.baths} bath{listing.baths !== 1 ? 's' : ''}
        </span>
        {listing.sqft && (
          <span className="flex items-center gap-1 font-medium">
            📐 {listing.sqft.toLocaleString()} sqft
          </span>
        )}
      </div>

      <p className="mt-2 text-3xl font-bold text-gray-900">
        {fmt$(listing.price.amount)}
        <span className="ml-1 text-base font-normal text-gray-500">/ {listing.price.period}</span>
      </p>

      {listing.description && (
        <p className="mt-4 whitespace-pre-line leading-relaxed text-gray-700">
          {listing.description}
        </p>
      )}
    </CollapsibleSection>
  );
}

/* ---- Commute Driving ---- */

function CommuteDrivingSection({ listing }: { listing: Listing }) {
  const { toWork, fromWork } = listing.commute.driving;

  const departures = ['7 AM', '9 AM', '12 PM', '5 PM'];
  const chartData = departures.map((label, i) => ({
    time: label,
    'To Work': toWork[i]?.durationMin ?? 0,
    'From Work': fromWork[i]?.durationMin ?? 0,
  }));

  const allDurations = [...toWork, ...fromWork].map((d) => d.durationMin).filter(Boolean);
  const avgMin = allDurations.length
    ? Math.round(allDurations.reduce((a, b) => a + b, 0) / allDurations.length)
    : null;
  const distMi = toWork[0]?.distanceMi ?? fromWork[0]?.distanceMi ?? null;

  return (
    <CollapsibleSection title="Commute Tracker (Driving)">
      <div className="h-64 w-full overflow-hidden rounded-lg sm:h-72">
        <MapContainer
          center={[listing.coordinates.lat, listing.coordinates.lng]}
          zoom={11}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
          <Marker position={[listing.coordinates.lat, listing.coordinates.lng]}>
            <Popup>Listing</Popup>
          </Marker>
          <Marker position={[FORT_MEADE.lat, FORT_MEADE.lng]}>
            <Popup>Fort Meade</Popup>
          </Marker>
        </MapContainer>
      </div>

      <div className="mt-4">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="time" />
            <YAxis unit=" min" />
            <Tooltip />
            <Bar dataKey="To Work" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            <Bar dataKey="From Work" fill="#f97316" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {distMi !== null && (
          <span className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">
            {distMi.toFixed(1)} mi
          </span>
        )}
        {avgMin !== null && (
          <span className={`rounded-full px-3 py-1 text-sm font-medium ${timeBadgeColor(avgMin)}`}>
            ~{avgMin} min avg
          </span>
        )}
      </div>
    </CollapsibleSection>
  );
}

/* ---- Public Transit ---- */

function TransitRouteCard({ route }: { route: TransitRoute }) {
  return (
    <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
      <div className="mb-2 flex flex-wrap gap-3 text-xs text-gray-500">
        <span>Depart {route.departAt}</span>
        <span>{route.totalMin} min total</span>
        <span>{route.transfers} transfer{route.transfers !== 1 ? 's' : ''}</span>
        <span>{route.walkMin} min walking</span>
      </div>
      <ol className="space-y-1">
        {route.steps.map((step, i) => (
          <li key={i} className={`pl-3 py-1 ${modeBorder(step.mode)}`}>
            <span className="mr-1.5">{modeIcon(step.mode)}</span>
            <span className="text-sm text-gray-700">{step.instruction}</span>
            <span className="ml-2 text-xs text-gray-400">{step.durationMin} min</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TransitSection({ listing }: { listing: Listing }) {
  const tabs = [
    { label: 'Fort Meade', routes: listing.commute.transit.fortMeade },
    { label: 'Washington Mall, D.C.', routes: listing.commute.transit.washingtonMallDC },
    { label: 'Baltimore', routes: listing.commute.transit.baltimoreMD },
  ] as const;

  const [activeTab, setActiveTab] = useState(0);
  const routes = tabs[activeTab].routes;

  const grouped = useMemo(() => {
    const map = new Map<string, TransitRoute[]>();
    for (const r of routes) {
      const key = r.departAt;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries());
  }, [routes]);

  return (
    <CollapsibleSection title="Public Transit Routes">
      <div className="flex gap-1 overflow-x-auto border-b border-gray-200">
        {tabs.map((t, i) => (
          <button
            key={t.label}
            type="button"
            onClick={() => setActiveTab(i)}
            className={`shrink-0 px-4 py-2 text-sm font-medium ${
              i === activeTab
                ? 'border-b-2 border-indigo-500 text-indigo-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {routes.length === 0 ? (
          <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
            No viable public transit routes found for this location
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map(([departure, group]) => (
              <div key={departure}>
                <h4 className="mb-2 text-sm font-semibold text-gray-600">Departing {departure}</h4>
                <div className="space-y-2">
                  {group.map((r, j) => (
                    <TransitRouteCard key={j} route={r} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </CollapsibleSection>
  );
}

/* ---- Cost Breakdown ---- */

function CostSection({ listing }: { listing: Listing }) {
  const c = listing.costBreakdown;
  const monthly = c.rent + c.utilities + c.parking + c.petRent;
  const firstMonth = monthly + c.securityDeposit + c.applicationFee;
  const annual = monthly * 12;

  const rows: [string, number][] = [
    ['Rent', c.rent],
    ['Utilities', c.utilities],
    ['Parking', c.parking],
    ['Pet Rent', c.petRent],
  ];

  return (
    <CollapsibleSection title="Cost Breakdown">
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([label, val]) => (
            <tr key={label} className="border-b border-gray-100">
              <td className="py-2 text-gray-600">{label}</td>
              <td className="py-2 text-right font-medium text-gray-900">{fmt$(val)}</td>
            </tr>
          ))}
          <tr className="border-b border-gray-200">
            <td className="py-2 font-bold text-gray-900">Monthly Total</td>
            <td className="py-2 text-right font-bold text-gray-900">{fmt$(monthly)}</td>
          </tr>
          <tr className="border-b border-gray-100">
            <td className="py-2 text-gray-600">
              First Month{' '}
              <span className="text-xs text-gray-400">(+ deposit & app fee)</span>
            </td>
            <td className="py-2 text-right font-medium text-gray-900">{fmt$(firstMonth)}</td>
          </tr>
          <tr>
            <td className="py-2 text-gray-600">Annual Projection</td>
            <td className="py-2 text-right font-medium text-gray-900">{fmt$(annual)}</td>
          </tr>
        </tbody>
      </table>
    </CollapsibleSection>
  );
}

/* ---- Parking ---- */

const parkingIcons: Record<string, string> = {
  garage: '🏗️',
  surface: '🅿️',
  street: '🛣️',
  none: '🚫',
  unknown: '❓',
};

function ParkingSection({ listing }: { listing: Listing }) {
  const p = listing.parking;
  const icon = parkingIcons[p.type] ?? '🅿️';
  const showWarning = p.type === 'unknown' || p.type === 'none';

  return (
    <CollapsibleSection title="Parking">
      <div className="flex items-center gap-4">
        <span className="text-4xl">{icon}</span>
        <div>
          <p className="text-lg font-semibold capitalize text-gray-900">{p.type}</p>
          <p className="text-sm text-gray-600">
            {p.included ? 'Included' : p.cost > 0 ? `${fmt$(p.cost)}/mo` : 'Cost unknown'}
          </p>
          <p className="text-sm text-gray-500">{p.spaces} space{p.spaces !== 1 ? 's' : ''}</p>
        </div>
      </div>
      {showWarning && (
        <div
          className={`mt-3 rounded-lg border px-4 py-3 text-sm ${
            p.type === 'none'
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-yellow-300 bg-yellow-50 text-yellow-800'
          }`}
        >
          {p.type === 'none'
            ? 'No parking available at this listing.'
            : 'Parking information is unknown — verify with the listing provider.'}
        </div>
      )}
    </CollapsibleSection>
  );
}

/* ---- Pet Policy ---- */

function PetSection({ listing }: { listing: Listing }) {
  const p = listing.pets;
  const status = p.allowed === true ? 'Allowed' : p.allowed === false ? 'Not Allowed' : 'Conditional';
  const statusColor =
    p.allowed === true
      ? 'text-green-700 bg-green-50'
      : p.allowed === false
        ? 'text-red-700 bg-red-50'
        : 'text-yellow-700 bg-yellow-50';

  return (
    <CollapsibleSection title="Pet Policy">
      <div className="flex items-center gap-3">
        <span className="text-3xl">🐾</span>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${statusColor}`}>
          {status}
        </span>
      </div>
      {p.restrictions && (
        <p className="mt-2 text-sm text-gray-600">{p.restrictions}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-4 text-sm text-gray-700">
        {p.deposit > 0 && <span>Deposit: {fmt$(p.deposit)}</span>}
        {p.monthlyRent > 0 && <span>Monthly pet rent: {fmt$(p.monthlyRent)}</span>}
      </div>
    </CollapsibleSection>
  );
}

/* ---- Nearby Amenities ---- */

function PlaceList({ places }: { places: NearbyPlace[] }) {
  if (places.length === 0) return <p className="text-sm text-gray-500">None found nearby.</p>;
  return (
    <ul className="divide-y divide-gray-100">
      {places.map((p, i) => (
        <li key={i} className="flex items-center justify-between py-2 text-sm">
          <span className="font-medium text-gray-800">{p.name}</span>
          <span className="flex items-center gap-3 text-gray-500">
            <span>{p.distanceMi.toFixed(1)} mi</span>
            <span>{p.driveMin} min</span>
            {p.rating > 0 && stars(p.rating)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function AmenitiesSection({ listing }: { listing: Listing }) {
  const n = listing.nearbyAmenities;
  const tabData = [
    { label: 'Grocery', places: n.grocery },
    { label: 'Bars & Nightlife', places: n.bars },
    { label: 'Museums & Culture', places: n.museums },
    { label: 'Parks', places: n.parks },
    { label: 'Gyms', places: n.gyms },
  ];
  const [tab, setTab] = useState(0);
  const activePlaces = tabData[tab].places;

  const avgGroceryCommute =
    n.grocery.length > 0
      ? Math.round(n.grocery.reduce((s, p) => s + p.driveMin, 0) / n.grocery.length)
      : null;

  return (
    <CollapsibleSection title="Nearby Amenities">
      <div className="flex gap-1 overflow-x-auto border-b border-gray-200">
        {tabData.map((t, i) => (
          <button
            key={t.label}
            type="button"
            onClick={() => setTab(i)}
            className={`shrink-0 px-3 py-2 text-sm font-medium ${
              i === tab
                ? 'border-b-2 border-indigo-500 text-indigo-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {activePlaces.length > 0 && (
          <div className="mb-3 h-48 overflow-hidden rounded-lg">
            <MapContainer
              center={[listing.coordinates.lat, listing.coordinates.lng]}
              zoom={13}
              scrollWheelZoom={false}
              className="h-full w-full"
            >
              <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
              <Marker position={[listing.coordinates.lat, listing.coordinates.lng]}>
                <Popup>Listing</Popup>
              </Marker>
            </MapContainer>
          </div>
        )}

        {tab === 0 && avgGroceryCommute !== null && (
          <p className="mb-2 text-sm font-medium text-gray-600">
            Average grocery commute: {avgGroceryCommute} min
          </p>
        )}

        <PlaceList places={activePlaces} />
      </div>

      {listing.propertyAmenities.length > 0 && (
        <div className="mt-5 border-t border-gray-200 pt-4">
          <h4 className="mb-2 text-sm font-semibold text-gray-700">Property Amenities</h4>
          <div className="flex flex-wrap gap-2">
            {listing.propertyAmenities.map((a) => (
              <span
                key={a}
                className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700"
              >
                {a}
              </span>
            ))}
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
}

/* ---- Safety ---- */

function crimeMarkerIcon(type: string) {
  const color = crimeColor(type);
  return L.divIcon({
    className: '',
    html: `<div style="width:12px;height:12px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 1px 3px rgba(0,0,0,.3)"></div>`,
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
}

function SafetySection({ listing }: { listing: Listing }) {
  const s = listing.safety;
  const trendArrow = s.crimeTrend.direction === 'up' ? '↑' : s.crimeTrend.direction === 'down' ? '↓' : '→';
  const trendColor =
    s.crimeTrend.direction === 'down' ? 'text-green-600' : s.crimeTrend.direction === 'up' ? 'text-red-600' : 'text-gray-600';

  const crimeCats: [string, number][] = [
    ['Theft', s.crimeCounts90d.theft],
    ['Burglary', s.crimeCounts90d.burglary],
    ['Assault', s.crimeCounts90d.assault],
    ['Vehicle Crime', s.crimeCounts90d.vehicleCrime],
    ['Vandalism', s.crimeCounts90d.vandalism],
  ];

  const riskColor =
    s.overallRisk === 'low'
      ? 'bg-green-100 text-green-800'
      : s.overallRisk === 'moderate'
        ? 'bg-yellow-100 text-yellow-800'
        : 'bg-red-100 text-red-800';

  return (
    <CollapsibleSection title="Safety & Crime Report">
      <div className="flex flex-wrap items-center gap-4">
        <div
          className={`flex h-16 w-16 items-center justify-center rounded-xl text-2xl font-bold text-white ${gradeColor(s.crimeGrade)}`}
        >
          {s.crimeGrade}
        </div>
        <div>
          <p className="text-sm text-gray-500">Crime Grade ({s.crimeGradeSource})</p>
          <div className="mt-1">
            <p className="text-sm text-gray-600">
              AreaVibes Livability
            </p>
            <div className="mt-1 h-3 w-48 overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all"
                style={{ width: `${Math.min(s.areaVibesLivability, 100)}%` }}
              />
            </div>
            <p className="mt-0.5 text-xs text-gray-500">{s.areaVibesLivability} / 100</p>
          </div>
        </div>
      </div>

      {s.recentCrimes.length > 0 && (
        <div className="mt-4 h-48 overflow-hidden rounded-lg">
          <MapContainer
            center={[listing.coordinates.lat, listing.coordinates.lng]}
            zoom={14}
            scrollWheelZoom={false}
            className="h-full w-full"
          >
            <TileLayer url={TILE_URL} attribution={TILE_ATTR} />
            {s.recentCrimes.map((c: CrimeIncident, i: number) =>
              c.lat && c.lng ? (
                <Marker key={i} position={[c.lat, c.lng]} icon={crimeMarkerIcon(c.type)}>
                  <Popup>
                    <strong>{c.type}</strong>
                    <br />
                    {c.description}
                    <br />
                    <span className="text-xs text-gray-400">{c.date}</span>
                  </Popup>
                </Marker>
              ) : null,
            )}
          </MapContainer>
        </div>
      )}

      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
            <th className="pb-2">Category</th>
            <th className="pb-2 text-right">Incidents (90d)</th>
          </tr>
        </thead>
        <tbody>
          {crimeCats.map(([cat, count]) => (
            <tr key={cat} className="border-b border-gray-100">
              <td className="py-1.5 text-gray-700">{cat}</td>
              <td className="py-1.5 text-right font-medium text-gray-900">{count}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
        <span className={`font-medium ${trendColor}`}>
          {trendArrow} {s.crimeTrend.percentChange}% ({s.crimeTrend.direction})
        </span>
        <span className="text-gray-600">
          Sex offenders within 1 mi: <strong>{s.sexOffendersWithin1mi}</strong>
        </span>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase ${riskColor}`}>
          {s.overallRisk} risk
        </span>
      </div>
    </CollapsibleSection>
  );
}

/* ---- Reviews ---- */

function ReviewsSection({ listing }: { listing: Listing }) {
  const r = listing.reviews;
  const sentTotal = r.sentiment.positive + r.sentiment.neutral + r.sentiment.negative;
  const sentPctPos = sentTotal > 0 ? (r.sentiment.positive / sentTotal) * 100 : 0;
  const sentPctNeu = sentTotal > 0 ? (r.sentiment.neutral / sentTotal) * 100 : 0;
  const sentPctNeg = sentTotal > 0 ? (r.sentiment.negative / sentTotal) * 100 : 0;

  const breakdownKeys = ['cleanliness', 'accuracy', 'communication', 'location', 'value'] as const;

  return (
    <CollapsibleSection title="Reviews & Trust">
      <div className="flex items-center gap-4">
        <span className="text-4xl font-bold text-gray-900">{r.overallRating.toFixed(1)}</span>
        <div>
          {stars(r.overallRating)}
          <p className="text-sm text-gray-500">{r.totalReviews} reviews</p>
        </div>
      </div>

      {r.breakdown && (
        <div className="mt-4 space-y-2">
          {breakdownKeys.map((key) => {
            const val = r.breakdown![key];
            return (
              <div key={key} className="flex items-center gap-3 text-sm">
                <span className="w-28 capitalize text-gray-600">{key}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${(val / 5) * 100}%` }}
                  />
                </div>
                <span className="w-8 text-right text-xs font-medium text-gray-700">
                  {val.toFixed(1)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {r.recentExcerpts.length > 0 && (
        <div className="mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
          {r.recentExcerpts.slice(0, 10).map((ex, i) => (
            <div key={i} className="rounded-lg bg-gray-50 p-3">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span className="font-medium text-gray-700">{ex.author}</span>
                <span>{ex.date}</span>
              </div>
              <div className="mt-0.5">{stars(ex.rating)}</div>
              <p className="mt-1 text-sm text-gray-700">{ex.text}</p>
            </div>
          ))}
        </div>
      )}

      {sentTotal > 0 && (
        <div className="mt-4">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
            Sentiment
          </p>
          <div className="flex h-4 overflow-hidden rounded-full">
            <div className="bg-green-500" style={{ width: `${sentPctPos}%` }} />
            <div className="bg-gray-400" style={{ width: `${sentPctNeu}%` }} />
            <div className="bg-red-500" style={{ width: `${sentPctNeg}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs text-gray-500">
            <span className="text-green-600">{Math.round(sentPctPos)}% positive</span>
            <span>{Math.round(sentPctNeu)}% neutral</span>
            <span className="text-red-600">{Math.round(sentPctNeg)}% negative</span>
          </div>
        </div>
      )}

      {r.googleMapsRating !== null && (
        <div className="mt-4 flex items-center gap-2 text-sm text-gray-600">
          <span className="font-medium">Google Maps:</span>
          {stars(r.googleMapsRating)}
          <span>({r.googleMapsReviewCount} reviews)</span>
        </div>
      )}

      {listing.hostTrust && <TrustPanel trust={listing.hostTrust} />}
    </CollapsibleSection>
  );
}

function TrustPanel({ trust }: { trust: NonNullable<Listing['hostTrust']> }) {
  const trustColors: Record<string, string> = {
    established: 'bg-green-100 text-green-800',
    new_verified: 'bg-blue-100 text-blue-800',
    use_caution: 'bg-red-100 text-red-800',
  };
  const trustLabels: Record<string, string> = {
    established: 'Established',
    new_verified: 'New & Verified',
    use_caution: 'Use Caution',
  };

  return (
    <div className="mt-5 rounded-lg border border-gray-200 bg-gray-50 p-4">
      <h4 className="mb-3 text-sm font-semibold text-gray-800">Trust Score</h4>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium text-gray-900">{trust.hostName}</span>
        <span className="text-xs text-gray-500">Member since {trust.memberSince}</span>
        {trust.isSuperhost && (
          <span className="rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800">
            ⭐ Superhost
          </span>
        )}
        {trust.identityVerified && (
          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
            ✓ Verified
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-sm text-gray-600">
        <span>Response rate: {trust.responseRate}%</span>
        <span>Response time: {trust.responseTime}</span>
      </div>
      {trust.fraudFlags.length > 0 && (
        <div className="mt-3 space-y-1">
          {trust.fraudFlags.map((flag, i) => (
            <div
              key={i}
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              ⚠ {flag}
            </div>
          ))}
        </div>
      )}
      <div className="mt-3">
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${trustColors[trust.trustLevel] ?? 'bg-gray-100 text-gray-700'}`}
        >
          {trustLabels[trust.trustLevel] ?? trust.trustLevel}
        </span>
      </div>
    </div>
  );
}

/* ---- Additional Renter Factors ---- */

function RenterFactorsSection({ listing }: { listing: Listing }) {
  const w = listing.walkability;
  const le = listing.lease;

  return (
    <CollapsibleSection title="Additional Renter Factors">
      <div className="flex flex-wrap justify-center gap-6">
        <ScoreBadge score={w.walkScore} label="Walk" size="lg" />
        <ScoreBadge score={w.transitScore} label="Transit" size="lg" />
        <ScoreBadge score={w.bikeScore} label="Bike" size="lg" />
      </div>

      <div className="mt-4 flex flex-wrap gap-4 text-sm text-gray-700">
        {le.minMonths !== null && (
          <span>
            Min lease: <strong>{le.minMonths} months</strong>
          </span>
        )}
        {le.availableDate && (
          <span>
            Available: <strong>{le.availableDate}</strong>
          </span>
        )}
      </div>
    </CollapsibleSection>
  );
}

/* ------------------------------------------------------------------ */
/*  Main page component                                                */
/* ------------------------------------------------------------------ */

export default function ListingDetail() {
  const { id } = useParams<{ id: string }>();
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setError('No listing ID provided.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    const filename = id.endsWith('.json') ? id : `${id}.json`;
    fetch(`${LISTINGS_BASE}${filename}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load listing (${res.status})`);
        return res.json() as Promise<Listing>;
      })
      .then((data) => {
        if (!cancelled) {
          setListing(data);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [id]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-gray-300 border-t-indigo-500" />
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50">
        <p className="text-lg text-red-600">{error ?? 'Listing not found.'}</p>
        <Link to="/" className="text-indigo-600 underline hover:text-indigo-800">
          ← Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-indigo-600"
          >
            ← Back to dashboard
          </Link>
          <ScoreBadge score={listing.score.overall} label="Overall" size="lg" />
        </div>

        <div className="space-y-5">
          {/* A: Overview */}
          <OverviewSection listing={listing} />

          {/* B: Commute Driving */}
          <CommuteDrivingSection listing={listing} />

          {/* B2: Transit */}
          <TransitSection listing={listing} />

          {/* C: Cost Breakdown (hidden for airbnb) */}
          {listing.source !== 'airbnb' && <CostSection listing={listing} />}

          {/* D: Parking */}
          <ParkingSection listing={listing} />

          {/* E: Pet Policy */}
          {listing.pets.mentioned && <PetSection listing={listing} />}

          {/* F: Nearby Amenities */}
          <AmenitiesSection listing={listing} />

          {/* G: Safety */}
          <SafetySection listing={listing} />

          {/* H: Reviews & Trust */}
          <ReviewsSection listing={listing} />

          {/* I: Additional Renter Factors */}
          <RenterFactorsSection listing={listing} />
        </div>
      </div>
    </div>
  );
}
