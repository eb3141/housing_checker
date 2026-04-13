function StarGlyph({ className }: { className?: string }) {
  return (
    <path
      strokeLinejoin="round"
      strokeLinecap="round"
      d="M12 2.5 14.7 9h7l-5.7 4.1 2.2 6.9L12 15.9 5.8 20l2.2-6.9L2.2 9h7L12 2.5Z"
      className={className}
    />
  );
}

function StarCell({ index, rating, max }: { index: number; rating: number; max: number }) {
  const prev = index;
  const v = Math.max(0, Math.min(max, rating)) - prev;
  const full = v >= 1;
  const half = !full && v >= 0.5;
  const gid = `star-half-${index}`;

  if (full) {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-amber-400" aria-hidden>
        <StarGlyph className="fill-current stroke-amber-500" strokeWidth="0.5" />
      </svg>
    );
  }

  if (half) {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="50%" stopColor="#fbbf24" />
            <stop offset="50%" stopColor="#e5e7eb" />
            <stop offset="100%" stopColor="#e5e7eb" />
          </linearGradient>
        </defs>
        <StarGlyph fill={`url(#${gid})`} className="stroke-gray-300" strokeWidth="1" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-gray-300" aria-hidden>
      <StarGlyph fill="none" className="stroke-current" strokeWidth="1" />
    </svg>
  );
}

export interface StarRatingProps {
  rating: number;
  max?: number;
}

export function StarRating({ rating, max = 5 }: StarRatingProps) {
  const clamped = Math.max(0, Math.min(max, rating));

  return (
    <div className="inline-flex items-center gap-1.5 text-gray-800">
      <span className="inline-flex items-center gap-0.5" aria-label={`Rating ${clamped} out of ${max}`}>
        {Array.from({ length: max }, (_, i) => (
          <StarCell key={i} index={i} rating={clamped} max={max} />
        ))}
      </span>
      <span className="text-sm font-semibold tabular-nums">{clamped.toFixed(1)}</span>
    </div>
  );
}
