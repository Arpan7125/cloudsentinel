import { useState } from 'react';
import { Search, RefreshCw, History, X } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { useAuditLogs } from '@/hooks/useApi';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatRelativeTime, cn } from '@/lib/utils';
import { EmptyState } from '@/components/shared/EmptyState';
import { MetricValue } from '@/components/shared/NotConfigured';
import { TableSkeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { pageVariants } from '@/lib/motion';

/**
 * Audit trail.
 *
 * The subtitle previously described this as a "cryptographically signed ledger".
 * It is an append-only SQLite table with request-id correlation — genuinely
 * useful, and genuinely not signed. The description now says what it is.
 */
export default function AuditLog() {
  const reduced = useReducedMotion() ?? false;
  const [actorInput, setActorInput] = useState('');
  const [actionInput, setActionInput] = useState('');
  const [filters, setFilters] = useState<{ actor?: string; action?: string }>({});

  const { data, isLoading, isFetching, refetch } = useAuditLogs({
    actor: filters.actor,
    action: filters.action,
    limit: 100,
  });

  // The endpoint returns { items, total }; the page renders the items.
  const logs = data?.items;
  const total = data?.total ?? null;

  const hasFilters = Boolean(filters.actor || filters.action);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters({
      actor: actorInput.trim() || undefined,
      action: actionInput.trim() || undefined,
    });
  };

  const handleClear = () => {
    setActorInput('');
    setActionInput('');
    setFilters({});
  };

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Audit Trail"
        subtitle="Append-only record of administrator and system actions, correlated by request ID"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <SectionCard title="Filter" bodyClassName="pt-4">
        <form onSubmit={handleFilterSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 space-y-1.5">
            <label htmlFor="filter-actor" className="metric-label block">Actor</label>
            <input
              id="filter-actor"
              type="text"
              value={actorInput}
              onChange={(e) => setActorInput(e.target.value)}
              placeholder="admin, ingest:aws-guardduty…"
              className="w-full rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs text-foreground placeholder:text-foreground-subtle focus-visible:border-primary focus-visible:outline-none"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <label htmlFor="filter-action" className="metric-label block">Action</label>
            <input
              id="filter-action"
              type="text"
              value={actionInput}
              onChange={(e) => setActionInput(e.target.value)}
              placeholder="LOGIN, POLICY_SIMULATED…"
              className="w-full rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs text-foreground placeholder:text-foreground-subtle focus-visible:border-primary focus-visible:outline-none"
            />
          </div>

          <div className="flex gap-2">
            <Button type="submit" className="gap-1.5">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Apply
            </Button>
            {hasFilters && (
              <Button type="button" variant="outline" onClick={handleClear} className="gap-1.5">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="Recorded actions"
        description={
          logs && total !== null ? `Showing ${logs.length} of ${total} entr${total === 1 ? 'y' : 'ies'}` : undefined
        }
        bodyClassName="p-0"
      >
        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : !logs || logs.length === 0 ? (
          <EmptyState
            icon={History}
            title={hasFilters ? 'No entries match your filter' : 'No actions recorded yet'}
            description={
              hasFilters
                ? 'Try a different actor or action.'
                : 'Sign-ins, policy changes, ingestion events and cryptographic operations are recorded here as they happen.'
            }
            className="py-12"
          />
        ) : (
          <div className="scroll-x">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Time</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead className="hidden md:table-cell">Target</TableHead>
                  <TableHead className="hidden lg:table-cell">Request ID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-foreground-muted">
                      {formatRelativeTime(entry.timestamp)}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-foreground">{entry.actor}</TableCell>
                    <TableCell className="text-xs font-semibold text-foreground">
                      {entry.action.replace(/_/g, ' ')}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={entry.outcome === 'SUCCESS' ? 'success' : 'destructive'}
                        className="text-[10px] font-semibold"
                      >
                        {entry.outcome}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-xs text-foreground-muted md:table-cell">
                      <MetricValue value={entry.targetType} />
                    </TableCell>
                    <TableCell className="hidden max-w-[12rem] truncate font-mono text-[10px] text-foreground-subtle lg:table-cell">
                      <MetricValue value={entry.requestId} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>
    </motion.div>
  );
}
