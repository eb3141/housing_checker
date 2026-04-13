export interface SafetyBadgeProps {
  risk: 'low' | 'moderate' | 'high';
  grade?: string;
}

const riskStyles: Record<SafetyBadgeProps['risk'], { ring: string; icon: string; label: string }> = {
  low: {
    ring: 'ring-green-500/30 bg-green-500/10',
    icon: 'text-green-600',
    label: 'text-green-700',
  },
  moderate: {
    ring: 'ring-yellow-500/40 bg-yellow-500/10',
    icon: 'text-yellow-600',
    label: 'text-yellow-800',
  },
  high: {
    ring: 'ring-red-500/30 bg-red-500/10',
    icon: 'text-red-600',
    label: 'text-red-700',
  },
};

function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 3 5 6v5c0 5 3.5 9 7 10 3.5-1 7-5 7-10V6l-7-3Z"
      />
    </svg>
  );
}

export function SafetyBadge({ risk, grade }: SafetyBadgeProps) {
  const s = riskStyles[risk];
  const riskLabel = risk === 'low' ? 'Low' : risk === 'moderate' ? 'Moderate' : 'High';

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-lg px-2 py-1 ring-1 ring-inset ${s.ring}`}
      title={`Safety risk: ${riskLabel}`}
    >
      <ShieldIcon className={`h-6 w-6 shrink-0 ${s.icon}`} />
      <div className="min-w-0">
        {grade ? (
          <div className={`text-lg font-bold leading-none ${s.label}`}>{grade}</div>
        ) : null}
        <div className={`text-[10px] font-medium uppercase tracking-wide ${s.label} opacity-90`}>{riskLabel} risk</div>
      </div>
    </div>
  );
}
