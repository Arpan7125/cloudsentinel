import { useMemo, useState } from 'react';
import type { TrustSession } from '@/types/api';
import { HIGH_RISK, pointsOf } from '@/lib/trust';
import { cn } from '@/lib/utils';
import { TrustBalance } from './TrustBalance';
import { TrustParts } from './TrustBar';

/** The active sessions on the balance, one at a time. */
export function SessionScale({ sessions, ownId }: { sessions: TrustSession[]; ownId: string | null }) {
  const [picked, setPicked] = useState<string | null>(ownId);
  const session = sessions.find((s) => s.id === picked) ?? sessions[0];
  const key = JSON.stringify(session.subScores);
  const points = useMemo(() => pointsOf(JSON.parse(key)), [key]);

  return (
    <section aria-label="Weigh a session" className="grid overflow-hidden rounded-card bg-sky text-sky-ink lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 p-5 pb-4">
        <TrustBalance points={points} score={session.trustScore} label={session.username} className="h-[230px] sm:h-[320px]" />
      </div>
      <div className="m-2 rounded-[0.5rem] bg-surface p-4 text-foreground">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Session on the scale">
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === session.id}
              onClick={() => setPicked(s.id)}
              className={cn(
                'min-h-9 rounded-md px-2.5 text-sm transition-colors duration-fast pointer-coarse:min-h-11',
                s.id === session.id ? 'bg-primary font-medium text-primary-foreground' : 'bg-surface-sunken hover:bg-border'
              )}
            >
              {s.username}{s.id === ownId && ' (you)'}
            </button>
          ))}
        </div>
        <p className="mt-5 text-sm text-foreground-muted" role="status">
          <span className="block text-4xl font-semibold tabular-nums tracking-tight text-foreground">{session.trustScore}</span>
          {session.trustScore < HIGH_RISK ? `Below ${HIGH_RISK}: high risk` : `Not below ${HIGH_RISK}: not high risk`}
        </p>
        <TrustParts points={points} className="mt-4 border-t border-border pt-4" />
      </div>
    </section>
  );
}
