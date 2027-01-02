import { HIGH_RISK, PARTS, type Points } from '@/lib/trust';
import { cn } from '@/lib/utils';

/**
 * A trust score as one bar out of 100: what each part adds, in its own colour,
 * with a tick at the high-risk line. The number always stands next to it in text.
 */
export function TrustBar({ points, className }: { points: Points; className?: string }) {
  return (
    <div className={cn('relative h-2 w-full', className)} aria-hidden="true">
      <div className="flex h-full overflow-hidden rounded-full bg-border">
        {PARTS.map(({ key, swatch }) => (
          points[key] > 0 && (
            <span key={key} className={cn('h-full border-y border-r border-foreground/55 first:border-l first:rounded-l-full', swatch)} style={{ width: `${points[key]}%` }} />
          )
        ))}
      </div>
      <span className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: `${HIGH_RISK}%` }} />
    </div>
  );
}

/** Names the colours of the bar and gives the points of each part. */
export function TrustParts({ points, className }: { points: Points; className?: string }) {
  return (
    <dl className={cn('space-y-2', className)}>
      {PARTS.map(({ key, label, most, swatch }) => (
        <div key={key} className="flex items-center gap-2 text-sm">
          <span className={cn('h-3 w-3 shrink-0 rounded-full ring-1 ring-foreground/25', swatch)} aria-hidden="true" />
          <dt className="text-foreground-muted">{label}</dt>
          <dd className="ml-auto font-medium tabular-nums text-foreground">{points[key]} of {most}</dd>
        </div>
      ))}
    </dl>
  );
}
