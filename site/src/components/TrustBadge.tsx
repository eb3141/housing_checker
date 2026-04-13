import type { TrustLevel } from '../types/listing';

export interface TrustBadgeProps {
  trustLevel: TrustLevel;
  compact?: boolean;
}

function EstablishedIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
  );
}

function VerifiedIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l2 2m6-2a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z" />
    </svg>
  );
}

function CautionIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
      />
    </svg>
  );
}

const shell = 'inline-flex items-center rounded-full font-semibold ring-1 ring-inset';

export function TrustBadge({ trustLevel, compact }: TrustBadgeProps) {
  const pad = compact ? 'gap-1 px-2 py-0.5 text-xs' : 'gap-2 px-3 py-1 text-sm';
  const icon = compact ? 'h-3.5 w-3.5' : 'h-4 w-4';

  if (trustLevel === 'established') {
    return (
      <span className={`${shell} ${pad} bg-green-500/15 text-green-800 ring-green-500/30`}>
        <EstablishedIcon className={`shrink-0 ${icon}`} />
        Established
      </span>
    );
  }

  if (trustLevel === 'new_verified') {
    return (
      <span className={`${shell} ${pad} bg-yellow-500/15 text-yellow-900 ring-yellow-500/35`}>
        <VerifiedIcon className={`shrink-0 ${icon}`} />
        {compact ? 'Verified' : 'New but Verified'}
      </span>
    );
  }

  return (
    <span className={`${shell} ${pad} bg-red-500/15 text-red-800 ring-red-500/30`}>
      <CautionIcon className={`shrink-0 ${icon}`} />
      {compact ? 'Caution' : 'Use Caution'}
    </span>
  );
}
