import { cn } from '@/lib/utils';

/**
 * Loading placeholder.
 *
 * Renders neutral bars only. Loading states must never show a plausible number
 * that then changes — a user who glances at the screen mid-fetch would read the
 * placeholder as data.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-surface-sunken', className)}
    />
  );
}

/** Skeleton shaped like a table, for list-heavy modules. */
export function TableSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('space-y-2 p-4', className)} role="status" aria-label="Loading">
      <Skeleton className="h-8 w-full" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/** Skeleton shaped like a row of metric cards. */
export function StatGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-28 rounded-card" />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}
