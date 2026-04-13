import type { Pets } from '../types/listing';

export interface PetBadgeProps {
  pets: Pets;
}

function PawIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8.5 9.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Zm7 0a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM6 13.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Zm12 0a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Zm-3.2 3.3c-.7 2.2-2.6 3.5-5.8 3.5s-5.1-1.3-5.8-3.5c-.3-1 .1-2.1 1.1-2.6 1.3-.6 3.2-.9 4.7-.9s3.4.3 4.7.9c1 .5 1.4 1.6 1.1 2.6Z" />
    </svg>
  );
}

export function PetBadge({ pets }: PetBadgeProps) {
  if (!pets.mentioned) return null;

  let tone: 'ok' | 'warn' | 'bad';
  if (pets.allowed === true) tone = 'ok';
  else if (pets.allowed === false) tone = 'bad';
  else tone = 'warn';

  const ring =
    tone === 'ok'
      ? 'ring-green-500/25 bg-green-500/5 text-green-800'
      : tone === 'bad'
        ? 'ring-red-500/25 bg-red-500/5 text-red-800'
        : 'ring-yellow-500/30 bg-yellow-500/5 text-yellow-900';

  const label =
    pets.allowed === true ? 'Pets allowed' : pets.allowed === false ? 'No pets' : 'Pets conditional';

  return (
    <div className={`inline-flex max-w-full items-start gap-2 rounded-lg px-2 py-1 ring-1 ring-inset ${ring}`}>
      <PawIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 text-xs leading-snug">
        <div className="font-semibold">{label}</div>
        {pets.restrictions ? <div className="text-gray-600">{pets.restrictions}</div> : null}
        {pets.deposit > 0 || pets.monthlyRent > 0 ? (
          <div className="mt-0.5 text-[11px] text-gray-600">
            {pets.deposit > 0 ? `Deposit $${pets.deposit}` : null}
            {pets.deposit > 0 && pets.monthlyRent > 0 ? ' · ' : null}
            {pets.monthlyRent > 0 ? `+$${pets.monthlyRent}/mo` : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
