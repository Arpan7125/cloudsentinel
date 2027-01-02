import { useMemo, useState } from 'react';
import type { TrustSession } from '@/types/api';
import { HIGH_RISK, pointsOf, roundingNote } from '@/lib/trust';
import { fieldClass } from '@/lib/formStyles';
import { cn } from '@/lib/utils';
import { TrustBalance } from './TrustBalance';
import { TrustParts } from './TrustBar';

/** The active sessions on the balance, one at a time. */
export function SessionScale({ sessions, ownId }: { sessions: TrustSession[]; ownId: string | null }) {
  const [picked, setPicked] = useState<string | null>(ownId);
  const session = sessions.find((s) => s.id === picked) ?? sessions[0];
  // One user can be signed in more than once; the start time tells those sessions apart.
  const nameOf = (s: TrustSession) => {
    const twice = sessions.filter((other) => other.username === s.username).length > 1;
    const since = twice ? `, since ${new Date(s.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
    return `${s.username}${since}${s.id === ownId ? ' (you)' : ''}`;
  };
  const key = JSON.stringify(session.subScores);
  const points = useMemo(() => pointsOf(JSON.parse(key)), [key]);

  return (
    <section aria-label="Weigh a session" className="grid overflow-hidden rounded-card bg-sky text-sky-ink lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 p-5 pb-4">
        <TrustBalance points={points} score={session.trustScore} label={session.username} className="h-[230px] sm:h-[320px]" />
      </div>
      <div className="m-2 rounded-[0.5rem] bg-surface p-4 text-foreground">
        {sessions.length > 8 ? (
          <select
            aria-label="Session on the scale"
            className={cn(fieldClass, 'w-full')}
            value={session.id}
            onChange={(e) => setPicked(e.target.value)}
          >
            {sessions.map((s) => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}
          </select>
        ) : (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Session on the scale">
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === session.id}
              onClick={() => setPicked(s.id)}
              className={cn(
                'min-h-9 rounded-md px-2.5 text-left text-sm transition-colors duration-fast pointer-coarse:min-h-11',
                s.id === session.id ? 'bg-primary font-medium text-primary-foreground' : 'bg-surface-sunken hover:bg-border'
              )}
            >
              {nameOf(s)}
            </button>
          ))}
        </div>
        )}
        <p className="mt-5 text-sm text-foreground-muted" role="status">
          <span className="block text-4xl font-semibold tabular-nums tracking-tight text-foreground">{session.trustScore}</span>
          Out of 100{roundingNote(points)}.{' '}
          {session.trustScore < HIGH_RISK ? `Below ${HIGH_RISK}: high risk` : `Not below ${HIGH_RISK}: not high risk`}
        </p>
        <TrustParts points={points} className="mt-4 border-t border-border pt-4" />
      </div>
    </section>
  );
}
