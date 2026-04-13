import type { ReactNode } from 'react';
import type { Parking } from '../types/listing';

export interface ParkingBadgeProps {
  parking: Parking;
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path strokeLinecap="round" d="M6 6 18 18M18 6 6 18" />
    </svg>
  );
}

function formatType(type: Parking['type']): string {
  switch (type) {
    case 'garage':
      return 'Garage';
    case 'surface':
      return 'Surface lot';
    case 'street':
      return 'Street';
    case 'none':
      return 'None';
    default:
      return 'Unknown';
  }
}

export function ParkingBadge({ parking }: ParkingBadgeProps) {
  const { available, included, type, spaces, cost } = parking;

  let tone: 'ok' | 'warn' | 'bad';
  let icon: ReactNode;
  let headline: string;

  if (!available || type === 'none') {
    tone = 'bad';
    icon = <XIcon className="h-4 w-4 text-red-600" />;
    headline = 'No parking';
  } else if (included || cost <= 0) {
    tone = 'ok';
    icon = <CheckIcon className="h-4 w-4 text-green-600" />;
    headline = 'Parking included';
  } else {
    tone = 'warn';
    icon = <CheckIcon className="h-4 w-4 text-yellow-600" />;
    headline = 'Parking extra';
  }

  const ring =
    tone === 'ok'
      ? 'ring-green-500/25 bg-green-500/5'
      : tone === 'warn'
        ? 'ring-yellow-500/30 bg-yellow-500/5'
        : 'ring-red-500/25 bg-red-500/5';

  const detailParts = [formatType(type)];
  if (available && spaces > 0) detailParts.push(`${spaces} space${spaces === 1 ? '' : 's'}`);
  if (available && !included && cost > 0) detailParts.push(`+$${cost}/mo`);

  return (
    <div className={`inline-flex max-w-full items-start gap-2 rounded-lg px-2 py-1 ring-1 ring-inset ${ring}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 text-xs leading-snug text-gray-800">
        <div className="font-semibold">{headline}</div>
        <div className="text-gray-600">{detailParts.join(' · ')}</div>
      </div>
    </div>
  );
}
