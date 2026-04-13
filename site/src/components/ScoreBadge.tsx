export type ScoreBadgeSize = 'sm' | 'md' | 'lg';

const sizeMap: Record<ScoreBadgeSize, { dim: number; stroke: number; text: string; label: string }> = {
  sm: { dim: 44, stroke: 3, text: 'text-xs font-semibold', label: 'text-[10px]' },
  md: { dim: 56, stroke: 4, text: 'text-sm font-bold', label: 'text-xs' },
  lg: { dim: 72, stroke: 4, text: 'text-lg font-bold', label: 'text-sm' },
};

function scoreColor(score: number): string {
  if (score >= 70) return '#22c55e';
  if (score >= 40) return '#eab308';
  return '#ef4444';
}

export interface ScoreBadgeProps {
  score: number;
  label?: string;
  size?: ScoreBadgeSize;
}

export function ScoreBadge({ score, label, size = 'md' }: ScoreBadgeProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const { dim, stroke, text, label: labelCls } = sizeMap[size];
  const r = (dim - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;
  const strokeColor = scoreColor(clamped);

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <div className="relative" style={{ width: dim, height: dim }}>
        <svg
          width={dim}
          height={dim}
          viewBox={`0 0 ${dim} ${dim}`}
          className="absolute inset-0 -rotate-90"
          aria-hidden
        >
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-gray-200"
          />
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${c}`}
          />
        </svg>
        <span
          className={`absolute inset-0 flex items-center justify-center ${text} text-gray-900`}
          style={{ transform: 'rotate(0deg)' }}
        >
          {Math.round(clamped)}
        </span>
      </div>
      {label ? <span className={`${labelCls} text-center leading-tight text-gray-500`}>{label}</span> : null}
    </div>
  );
}
