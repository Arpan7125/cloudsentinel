import { type LucideIcon, TrendingDown, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { MetricValue } from '@/components/shared/NotConfigured';
import { cardVariants, useCardInteraction } from '@/lib/motion';
import { useReducedMotion } from 'framer-motion';

interface StatCardProps {
  title: string;
  /** Null renders as "—". Callers must pass null rather than 0 for unknowns. */
  value: number | string | null;
  /** Null hides the trend row entirely — no baseline means no trend to show. */
  change?: number | null;
  changeLabel?: string;
  icon: LucideIcon;
  suffix?: string;
  loading?: boolean;
  className?: string;
  accent?: 'primary' | 'danger' | 'success' | 'warning' | 'accent';
  /** Explains what the number counts, shown under the value. */
  hint?: string;
  id?: string;
}

const accentMap = {
  primary: { bar: 'bg-primary', chip: 'bg-primary-soft text-primary' },
  danger: { bar: 'bg-danger', chip: 'bg-danger-soft text-danger' },
  success: { bar: 'bg-success', chip: 'bg-success-soft text-success' },
  warning: { bar: 'bg-warning', chip: 'bg-warning-soft text-warning' },
  accent: { bar: 'bg-accent', chip: 'bg-primary-soft text-accent' },
} as const;

export function StatCard({
  title,
  value,
  change,
  changeLabel = 'vs previous 24h',
  icon: Icon,
  suffix = '',
  loading = false,
  className,
  accent = 'primary',
  hint,
  id,
}: StatCardProps) {
  const reduced = useReducedMotion() ?? false;
  const interaction = useCardInteraction();
  const tone = accentMap[accent];

  if (loading) {
    return (
      <div
        className={cn('surface-card h-36 animate-pulse p-5', className)}
        role="status"
        aria-label={`Loading ${title}`}
      />
    );
  }

  const hasTrend = typeof change === 'number';
  const isPositive = hasTrend && change > 0;
  const TrendIcon = isPositive ? TrendingUp : TrendingDown;

  return (
    <motion.div
      id={id}
      variants={cardVariants(reduced)}
      {...interaction}
      className={cn(
        'surface-card relative flex flex-col justify-between gap-3 overflow-hidden p-5',
        'transition-[border-color,box-shadow] duration-base ease-standard',
        'hover:border-border-strong hover:shadow-raised',
        className
      )}
    >
      <span className={cn('absolute inset-y-0 left-0 w-1', tone.bar)} aria-hidden="true" />

      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', tone.chip)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>

      <div className="space-y-1">
        <p className="metric-value text-4xl sm:text-5xl">
          <MetricValue value={value} suffix={suffix} />
        </p>

        {hasTrend ? (
          <p
            className={cn(
              'flex items-center gap-1 text-xs font-medium',
              isPositive ? 'text-danger' : 'text-success'
            )}
          >
            <TrendIcon className="h-3 w-3" aria-hidden="true" />
            <span>
              {isPositive ? '+' : ''}
              {change}
            </span>
            <span className="font-normal text-foreground-subtle">{changeLabel}</span>
          </p>
        ) : (
          hint && <p className="text-xs text-foreground-muted">{hint}</p>
        )}
      </div>
    </motion.div>
  );
}
