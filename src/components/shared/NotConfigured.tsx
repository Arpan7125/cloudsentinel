import { PlugZap, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface NotConfiguredProps {
  /** What is unavailable, e.g. "TEE remote attestation". */
  title: string;
  /** Why it cannot run here. Shown verbatim from the server. */
  detail: string;
  /** Environment variables that would enable it. */
  requires?: string[];
  icon?: LucideIcon;
  className?: string;
}

/**
 * The state a module renders when its backing integration is not connected.
 *
 * This deliberately shows no score, no gauge, and no sample rows. A greyed-out
 * chart or a placeholder percentage would still read as a measurement, and on a
 * security dashboard that is worse than showing nothing. It names what is
 * missing and what would fix it.
 */
export function NotConfigured({
  title,
  detail,
  requires,
  icon: Icon = PlugZap,
  className,
}: NotConfiguredProps) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col items-center justify-center gap-4 rounded-card border border-dashed',
        'border-border-strong bg-surface-sunken px-6 py-12 text-center',
        className
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-warning-soft">
        <Icon className="h-6 w-6 text-warning" aria-hidden="true" />
      </div>

      <div className="max-w-prose space-y-2">
        <p className="text-sm font-semibold text-foreground">{title} is not connected</p>
        <p className="text-xs leading-relaxed text-foreground-muted">{detail}</p>
      </div>

      {requires && requires.length > 0 && (
        <div className="space-y-1.5">
          <p className="metric-label">Set to enable</p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {requires.map((key) => (
              <code
                key={key}
                className="rounded-sm border border-border bg-surface px-2 py-1 font-mono text-[11px] text-foreground-muted"
              >
                {key}
              </code>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Renders a value, or an em dash when the platform genuinely has nothing to
 * report. Use everywhere a metric can be null — never `?? 0`, which turns
 * "unknown" into a measured zero.
 */
export function MetricValue({
  value,
  suffix = '',
  className,
}: {
  value: number | string | null | undefined;
  suffix?: string;
  className?: string;
}) {
  if (value === null || value === undefined || value === '') {
    return (
      <span className={cn('text-foreground-subtle', className)} title="Not reported">
        —
      </span>
    );
  }
  return (
    <span className={className}>
      {value}
      {suffix && <span className="ml-0.5 text-[0.7em] font-semibold text-foreground-subtle">{suffix}</span>}
    </span>
  );
}
