export interface FraudWarningProps {
  flags: string[];
  trustLevel: string;
  compact?: boolean;
}

export function FraudWarning({ flags, trustLevel, compact }: FraudWarningProps) {
  if (flags.length === 0 && trustLevel !== 'use_caution') return null;

  const caution = trustLevel === 'use_caution';

  if (compact) {
    const n = flags.length;
    return (
      <div className="rounded-md border border-orange-200 bg-gradient-to-r from-orange-50 to-red-50 px-2 py-1 text-[11px] text-orange-950">
        <span className="font-bold">Warning</span>
        {n > 0 ? <span>{` · ${n} flag${n === 1 ? '' : 's'}`}</span> : null}
        {n === 0 && caution ? <span> · Host caution</span> : null}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-gradient-to-br from-orange-50 via-red-50 to-red-50 p-3 text-sm text-red-950 shadow-sm">
      <div className="font-bold">Warning</div>
      {caution ? <div className="mt-1 font-medium">Host trust: use caution.</div> : null}
      {flags.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {flags.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
