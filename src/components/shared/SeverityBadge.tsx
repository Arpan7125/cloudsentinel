import { cn } from '@/lib/utils';
import type { Severity } from '@/types/security';

interface SeverityBadgeProps {
  severity: Severity;
  className?: string;
  showDot?: boolean;
}

/**
 * Severity chip.
 *
 * Colours resolve through the `severity.*` scale in tailwind.config.ts, which
 * reads the `--severity-*` tokens. The foreground of each pair is tuned in
 * tokens.css to clear 4.5:1 against its own soft background, so these remain
 * legible when the theme changes.
 */
const severityConfig: Record<Severity, { label: string; classes: string; dotColor: string }> = {
  critical: {
    label: 'Critical',
    classes: 'bg-severity-critical-soft text-severity-critical border-severity-critical/30',
    dotColor: 'bg-severity-critical',
  },
  high: {
    label: 'High',
    classes: 'bg-severity-high-soft text-severity-high border-severity-high/30',
    dotColor: 'bg-severity-high',
  },
  medium: {
    label: 'Medium',
    classes: 'bg-severity-medium-soft text-severity-medium border-severity-medium/30',
    dotColor: 'bg-severity-medium',
  },
  low: {
    label: 'Low',
    classes: 'bg-severity-low-soft text-severity-low border-severity-low/30',
    dotColor: 'bg-severity-low',
  },
  info: {
    label: 'Info',
    classes: 'bg-severity-info-soft text-severity-info border-severity-info/30',
    dotColor: 'bg-severity-info',
  },
};

export function SeverityBadge({ severity, className, showDot = true }: SeverityBadgeProps) {
  const config = severityConfig[severity] ?? severityConfig.info;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        config.classes,
        className
      )}
    >
      {showDot && <span className={cn('h-1.5 w-1.5 rounded-full', config.dotColor)} aria-hidden="true" />}
      {config.label}
    </span>
  );
}

export { severityConfig };
