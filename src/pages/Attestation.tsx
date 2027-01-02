import { BadgeCheck, ShieldAlert, Clock, SkipForward, RefreshCw, ShieldQuestion, Server } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAttestationSummary, useAttestationRecords } from '@/hooks/useSecurityData';
import { formatRelativeTime, formatDate, cn, providerLabel } from '@/lib/utils';
import { EmptyState } from '@/components/shared/EmptyState';
import { NotConfigured, MetricValue } from '@/components/shared/NotConfigured';
import { TableSkeleton, Skeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { pageVariants } from '@/lib/motion';

const statusConfig = {
  pass: { icon: BadgeCheck, tone: 'text-success', variant: 'success' as const },
  fail: { icon: ShieldAlert, tone: 'text-danger', variant: 'destructive' as const },
  pending: { icon: Clock, tone: 'text-warning', variant: 'warning' as const },
  skip: { icon: SkipForward, tone: 'text-foreground-subtle', variant: 'secondary' as const },
};

/**
 * Remote attestation.
 *
 * Everything on this page is gated on whether an attestation provider is
 * connected. When it is not, no posture ring and no records table are rendered:
 * this module previously showed a permanent green "Overall Posture" gauge and a
 * standing red banner reading "Control CC-004 is failing — signature
 * mismatches", both driven entirely by seed rows that nothing ever verified or
 * updated.
 */
export default function Attestation() {
  const reduced = useReducedMotion() ?? false;
  const { data: summary, isLoading: summaryLoading, refetch: refetchSummary, isFetching } = useAttestationSummary();
  const { data: records, isLoading: recordsLoading, refetch: refetchRecords } = useAttestationRecords();

  const configured = summary?.configured === true;

  const handleRefresh = () => {
    refetchSummary();
    refetchRecords();
  };

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Attestation"
        subtitle="Hardware integrity verification for TEE enclaves and confidential VMs"
        actions={
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {summaryLoading ? (
        <Skeleton className="h-48 rounded-card" />
      ) : !configured ? (
        <NotConfigured
          title="TEE remote attestation"
          detail={
            summary?.detail
            ?? 'Quote verification requires attesting hardware and a reachable manufacturer certificate service.'
          }
          requires={summary?.requires}
          icon={ShieldQuestion}
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-4">
          <SectionCard className="xl:col-span-1" bodyClassName="flex flex-col items-center gap-6 py-6">
            <p className="metric-label">Verified posture</p>

            <div className="relative flex h-32 w-32 items-center justify-center">
              <svg className="absolute h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="40" fill="none" stroke="hsl(var(--border))" strokeWidth="10" />
                {/* Only drawn when a score exists. A ring at 0 or 100 with
                    nothing verified would be a fabricated reading. */}
                {summary?.healthScore !== null && summary?.healthScore !== undefined && (
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    fill="none"
                    stroke={summary.healthScore >= 80 ? 'hsl(var(--success))' : 'hsl(var(--warning))'}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray="251"
                    strokeDashoffset={251 - (251 * summary.healthScore) / 100}
                    className="transition-[stroke-dashoffset] duration-slow ease-out"
                  />
                )}
              </svg>
              <p className="metric-value text-3xl">
                {summary?.healthScore === null || summary?.healthScore === undefined
                  ? '—'
                  : `${summary.healthScore}%`}
              </p>
            </div>

            <dl className="grid w-full grid-cols-2 gap-2">
              {[
                { label: 'Passing', value: summary?.passing, tone: 'text-success' },
                { label: 'Failing', value: summary?.failing, tone: 'text-danger' },
                { label: 'Pending', value: summary?.pending, tone: 'text-warning' },
                { label: 'Skipped', value: summary?.skipped, tone: 'text-foreground-subtle' },
              ].map(({ label, value, tone }) => (
                <div key={label} className="rounded-md border border-border bg-surface-sunken px-3 py-2">
                  <dd className={cn('font-mono text-sm font-semibold tabular-nums', tone)}>
                    <MetricValue value={value ?? null} />
                  </dd>
                  <dt className="mt-0.5 text-xs text-foreground-muted">{label}</dt>
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard
            className="xl:col-span-3"
            title="Attestation records"
            description={
              records ? `${records.length} record${records.length === 1 ? '' : 's'}` : undefined
            }
            bodyClassName="p-0"
          >
            {recordsLoading ? (
              <TableSkeleton rows={4} />
            ) : !records || records.length === 0 ? (
              <EmptyState
                icon={Server}
                title="No attestation records"
                description="Records appear here after the attestation provider returns a verified quote."
                className="py-12"
              />
            ) : (
              <div className="scroll-x">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-10">Status</TableHead>
                      <TableHead>Control</TableHead>
                      <TableHead>Resource</TableHead>
                      <TableHead className="hidden md:table-cell">Provider</TableHead>
                      <TableHead className="hidden lg:table-cell">Last checked</TableHead>
                      <TableHead className="hidden lg:table-cell">Next check</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((record) => {
                      const sc = statusConfig[record.status as keyof typeof statusConfig] ?? statusConfig.pending;
                      const StatusIcon = sc.icon;
                      return (
                        <TableRow key={record.id}>
                          <TableCell>
                            <StatusIcon className={cn('h-5 w-5', sc.tone)} aria-label={record.status} />
                          </TableCell>
                          <TableCell>
                            <p className="text-sm font-semibold text-foreground">{record.controlName}</p>
                            <p className="mt-0.5 font-mono text-xs text-foreground-muted">{record.controlId}</p>
                          </TableCell>
                          <TableCell>
                            <p className="text-sm text-foreground">{record.resourceName}</p>
                            <p className="text-xs text-foreground-muted">{record.resourceType}</p>
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            <Badge variant="secondary" className="text-xs font-semibold">
                              {providerLabel(record.provider)}
                            </Badge>
                          </TableCell>
                          <TableCell className="hidden font-mono text-xs text-foreground-muted lg:table-cell">
                            {formatRelativeTime(record.lastChecked)}
                          </TableCell>
                          <TableCell className="hidden font-mono text-xs text-foreground-muted lg:table-cell">
                            {formatDate(record.nextCheck)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </motion.div>
  );
}
