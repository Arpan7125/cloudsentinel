import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { MetricValue } from '@/components/shared/NotConfigured';

interface StatCardProps {
  title: string;
  /** Null renders as "—". Callers must pass null rather than 0 for unknowns. */
  value: number | string | null;
  /** Null hides the trend row entirely — no baseline means no trend to show. */
  change?: number | null;
  changeLabel?: string;
  suffix?: string;
  loading?: boolean;
  className?: string;
  /** Explains what the number counts, shown under the value. */
  hint?: ReactNode;
  id?: string;
}

/** One figure of a `.stat-row`: a label, the number, and what it counts. */
export function StatCard({ title, value, change, changeLabel = 'than the 24 hours before', suffix = '', loading = false, className, hint, id }: StatCardProps) {
  if (loading) {
    return <div className={cn('h-36 bg-surface p-5', className)} role="status" aria-label={`Loading ${title}`} />;
  }

  return (
    <div id={id} className={cn('bg-surface p-5', className)}>
      <p className="text-sm font-medium text-foreground-muted">{title}</p>
      <p className="metric-value mt-2 text-4xl sm:text-5xl">
        <MetricValue value={value} suffix={suffix} />
      </p>
      <p className="mt-2 text-sm leading-snug text-foreground-muted">
        {typeof change === 'number'
          ? change === 0
            ? 'As many detected as in the 24 hours before'
            : `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} ${changeLabel}`
          : hint}
      </p>
    </div>
  );
}
