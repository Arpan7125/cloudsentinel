import { useEffect, useRef, useState } from 'react';
import { Search, RefreshCw, AlertTriangle, CheckCircle2, Server, X, Cloud, Globe2 } from 'lucide-react';
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useThreats, useResolveThreat } from '@/hooks/useApi';
import { formatRelativeTime, cn } from '@/lib/utils';
import { SeverityBadge } from '@/components/shared/SeverityBadge';
import { EmptyState } from '@/components/shared/EmptyState';
import { MetricValue } from '@/components/shared/NotConfigured';
import { TableSkeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { pageVariants, alertVariants } from '@/lib/motion';
import { ThreatMap } from '@/components/shared/ThreatMap';
import type { Severity } from '@/types/security';

const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

const SEVERITY_STROKE: Record<Severity, string> = {
  critical: 'hsl(var(--severity-critical))',
  high: 'hsl(var(--severity-high))',
  medium: 'hsl(var(--severity-medium))',
  low: 'hsl(var(--severity-low))',
  info: 'hsl(var(--severity-info))',
};

const TIME_RANGES = [
  { key: '1h', label: '1h', ms: 60 * 60 * 1000 },
  { key: '24h', label: '24h', ms: 24 * 60 * 60 * 1000 },
  { key: '7d', label: '7d', ms: 7 * 24 * 60 * 60 * 1000 },
  { key: 'all', label: 'All', ms: Infinity },
] as const;
type TimeRange = (typeof TIME_RANGES)[number]['key'];

const SOURCE_LABEL: Record<string, string> = {
  'aws-guardduty': 'AWS GuardDuty',
  'gcp-pubsub': 'GCP Pub/Sub',
  manual: 'Manual',
};

/**
 * Threat intelligence.
 *
 * Two things were removed here. The severity donut had hardcoded
 * `strokeDashoffset` values of 180/100/30, so its segments never reflected the
 * underlying counts while being captioned "dynamic distribution". And the
 * "Live Ingestion Geolocation Map Simulation" was a fixed SVG arc between two
 * static points, labelled with coordinates that came from a hardcoded template
 * table rather than from any geolocation lookup.
 *
 * The donut below is computed from real counts. Location is shown only when the
 * ingested event actually reported it.
 */
export default function Threats() {
  const reduced = useReducedMotion() ?? false;
  const { data: threats, isLoading, refetch, isFetching } = useThreats();
  const resolve = useResolveThreat();

  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mapRange, setMapRange] = useState<TimeRange>('7d');

  // The detail panel opens below the table, often out of view.
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedId) detailRef.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [selectedId, reduced]);

  // The map shows incidents detected within the chosen window. Only those whose
  // source event carried coordinates can be drawn; the rest are counted below
  // the map rather than placed anywhere.
  const rangeMs = TIME_RANGES.find((r) => r.key === mapRange)!.ms;
  const inRange = (threats ?? []).filter((t) => Date.now() - new Date(t.detectedAt).getTime() <= rangeMs);
  const located = inRange.filter((t) => t.lat !== null && t.lng !== null);

  const activeThreats = (threats ?? []).filter((t) => t.status === 'active');

  const filtered = (threats ?? []).filter((threat) => {
    const matchesSeverity = severityFilter === 'all' || threat.severity === severityFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      q === ''
      || threat.title.toLowerCase().includes(q)
      || threat.category.toLowerCase().includes(q)
      // sourceIp may legitimately be null — no coercion to a placeholder string.
      || (threat.sourceIp?.toLowerCase().includes(q) ?? false);
    return matchesSeverity && matchesSearch;
  });

  const selectedThreat = threats?.find((t) => t.id === selectedId) ?? null;

  const counts = SEVERITY_ORDER.reduce<Record<Severity, number>>((acc, sev) => {
    acc[sev] = activeThreats.filter((t) => t.severity === sev).length;
    return acc;
  }, {} as Record<Severity, number>);

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Threats"
        subtitle={`${activeThreats.length} active incident${activeThreats.length === 1 ? '' : 's'} ingested from cloud security findings`}
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <SectionCard
        title="Threat origins"
        description="Incidents at the location their source event reported. Updates live as events are ingested."
        actions={
          <div role="group" aria-label="Time range" className="flex rounded-md border border-border bg-surface-sunken p-0.5">
            {TIME_RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => setMapRange(r.key)}
                aria-pressed={mapRange === r.key}
                className={cn(
                  'rounded-sm px-2.5 py-1 text-xs font-semibold transition-colors duration-fast',
                  mapRange === r.key ? 'bg-primary text-primary-foreground' : 'text-foreground-muted hover:text-foreground'
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
        }
        bodyClassName="space-y-3"
      >
        {isLoading ? (
          <div className="aspect-[2/1] w-full animate-pulse rounded-md bg-surface-sunken" />
        ) : (
          <div className="relative overflow-hidden rounded-md border border-border bg-canvas">
            <ThreatMap threats={located} selectedId={selectedId} onSelect={(id) => setSelectedId(id === selectedId ? null : id)} />
            {located.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="max-w-sm rounded-card border border-border bg-surface/95 px-5 py-4 text-center shadow-raised">
                  <Globe2 className="mx-auto h-5 w-5 text-foreground-subtle" aria-hidden="true" />
                  <p className="mt-2 text-sm font-semibold text-foreground">Nothing to plot in this window</p>
                  <p className="mt-1 text-xs leading-relaxed text-foreground-muted">
                    {inRange.length === 0
                      ? 'No incidents were ingested in this time range.'
                      : 'None of these incidents reported a location. GuardDuty findings with remote IP geolocation appear here.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-foreground-muted">
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="Severity legend">
            {SEVERITY_ORDER.filter((s) => s !== 'info').map((sev) => (
              <li key={sev} className="flex items-center gap-1.5 capitalize">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: SEVERITY_STROKE[sev] }} aria-hidden="true" />
                {sev}
              </li>
            ))}
            <li className="text-foreground-subtle">Pulsing: active, detected in the last hour · Faded: resolved</li>
          </ul>
          <p className="font-mono tabular-nums">
            {located.length} plotted
            {inRange.length - located.length > 0 && ` · ${inRange.length - located.length} without a reported location`}
          </p>
        </div>
      </SectionCard>

      <div className="grid gap-6 2xl:grid-cols-4">
        <SectionCard
          className="2xl:col-span-1"
          title="Severity distribution"
          description="Active incidents by severity"
          bodyClassName="flex flex-col items-center gap-5 py-6"
        >
          <SeverityDonut counts={counts} total={activeThreats.length} />

          <ul className="w-full space-y-1.5">
            {SEVERITY_ORDER.filter((sev) => counts[sev] > 0).map((sev) => (
              <li key={sev} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 capitalize text-foreground-muted">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: SEVERITY_STROKE[sev] }}
                    aria-hidden="true"
                  />
                  {sev}
                </span>
                <span className="font-mono tabular-nums text-foreground">{counts[sev]}</span>
              </li>
            ))}
            {activeThreats.length === 0 && (
              <li className="text-center text-xs text-foreground-subtle">No active incidents</li>
            )}
          </ul>
        </SectionCard>

        <SectionCard
          className="2xl:col-span-3"
          title="Incident log"
          description={`${filtered.length} matching incident${filtered.length === 1 ? '' : 's'}`}
          bodyClassName="p-0"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-foreground-subtle"
                  aria-hidden="true"
                />
                <label htmlFor="threat-search" className="sr-only">Search incidents</label>
                <input
                  id="threat-search"
                  type="search"
                  placeholder="Search title, IP, category…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={cn(
                    'w-44 rounded-md border border-border bg-surface-sunken py-1.5 pl-8 pr-3 text-xs',
                    'text-foreground placeholder:text-foreground-subtle focus-visible:border-primary focus-visible:outline-none'
                  )}
                />
              </div>

              <div
                role="group"
                aria-label="Filter by severity"
                className="flex rounded-md border border-border bg-surface-sunken p-0.5"
              >
                {(['all', 'critical', 'high', 'medium', 'low'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    aria-pressed={severityFilter === sev}
                    className={cn(
                      'rounded-sm px-2.5 py-1 text-xs font-semibold capitalize transition-colors duration-fast',
                      severityFilter === sev
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground-muted hover:text-foreground'
                    )}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            </div>
          }
        >
          {isLoading ? (
            <TableSkeleton rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={AlertTriangle}
              title={threats?.length === 0 ? 'No incidents ingested' : 'No incidents match your filters'}
              description={
                threats?.length === 0
                  ? 'Incidents appear here when a connected cloud source posts a GuardDuty finding or Pub/Sub message.'
                  : 'Try a different severity or search term.'
              }
              className="py-12"
            />
          ) : (
            <div className="scroll-x">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Incident</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Source IP</TableHead>
                    <TableHead className="hidden lg:table-cell">Risk</TableHead>
                    <TableHead className="hidden lg:table-cell">Detected</TableHead>
                    <TableHead className="action-cell">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((threat) => (
                    <TableRow
                      key={threat.id}
                      onClick={() => setSelectedId(threat.id === selectedId ? null : threat.id)}
                      className="cursor-pointer"
                    >
                      <TableCell>
                        <button type="button" aria-expanded={threat.id === selectedId}
                          className="text-left text-sm font-semibold text-foreground hover:underline">
                          {threat.title}
                        </button>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-foreground-muted">
                          <Cloud className="h-3 w-3" aria-hidden="true" />
                          {SOURCE_LABEL[threat.source] ?? threat.source}
                          {!threat.title.endsWith(threat.category) && (
                            <><span aria-hidden="true">·</span> {threat.category}</>
                          )}
                        </p>
                      </TableCell>
                      <TableCell><SeverityBadge severity={threat.severity} /></TableCell>
                      <TableCell>
                        <Badge
                          variant={threat.status === 'active' ? 'destructive' : 'success'}
                          className="text-xs font-semibold capitalize"
                        >
                          {threat.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs text-foreground-muted md:table-cell">
                        <MetricValue value={threat.sourceIp} />
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs font-semibold text-foreground lg:table-cell">
                        <MetricValue value={threat.riskScore} />
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs text-foreground-muted lg:table-cell">
                        {formatRelativeTime(threat.detectedAt)}
                      </TableCell>
                      <TableCell className="action-cell">
                        {threat.status === 'active' && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5"
                            disabled={resolve.isPending}
                            onClick={(e) => {
                              e.stopPropagation();
                              resolve.mutate(threat.id);
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Resolve
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>
      </div>

      <AnimatePresence>
        {selectedThreat && (
          <motion.div
            ref={detailRef}
            variants={alertVariants(reduced)}
            initial="initial"
            animate="animate"
            exit="exit"
            className="surface-card p-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-foreground">{selectedThreat.title}</h3>
                <p className="mt-1 text-sm text-foreground-muted">{selectedThreat.description}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSelectedId(null)}
                aria-label="Close incident detail"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            {/* Every field below shows "—" when the source event omitted it. */}
            <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <DetailField label="Reported by" value={SOURCE_LABEL[selectedThreat.source] ?? selectedThreat.source} />
              <DetailField label="Source IP" value={selectedThreat.sourceIp} mono />
              <DetailField label="Destination" value={selectedThreat.destinationIp} mono />
              <DetailField label="Protocol" value={selectedThreat.protocol} mono />
              <DetailField label="Risk score" value={selectedThreat.riskScore} mono />
              <DetailField label="MITRE tactic" value={selectedThreat.mitreTactic} />
              <DetailField
                label="Reported location"
                value={
                  selectedThreat.country || selectedThreat.region
                    ? [selectedThreat.region, selectedThreat.country].filter(Boolean).join(', ')
                    : null
                }
              />
              <DetailField
                label="Coordinates"
                value={
                  selectedThreat.lat !== null && selectedThreat.lng !== null
                    ? `${selectedThreat.lat}, ${selectedThreat.lng}`
                    : null
                }
                mono
              />
            </dl>

            <div className="mt-5 border-t border-border pt-4">
              <p className="metric-label">Affected resources</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedThreat.affectedResources.length > 0 ? (
                  selectedThreat.affectedResources.map((r) => (
                    <Badge key={r} variant="secondary" className="gap-1 text-xs font-semibold">
                      <Server className="h-2.5 w-2.5" aria-hidden="true" />
                      {r}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-foreground-subtle">None reported</span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function DetailField({
  label,
  value,
  mono,
}: {
  label: string;
  value: string | number | null;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="metric-label">{label}</dt>
      <dd className={cn('mt-1 truncate text-sm text-foreground', mono && 'font-mono text-xs')}>
        <MetricValue value={value} />
      </dd>
    </div>
  );
}

/**
 * Donut whose arc lengths are the real proportions of the counts passed in.
 * Each segment's dash length is its share of the circumference and each is
 * rotated by the running total of the segments before it.
 */
function SeverityDonut({ counts, total }: { counts: Record<Severity, number>; total: number }) {
  const RADIUS = 40;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  let offset = 0;
  const segments = SEVERITY_ORDER.filter((sev) => counts[sev] > 0).map((sev) => {
    const share = counts[sev] / total;
    const length = share * CIRCUMFERENCE;
    const segment = { sev, length, offset };
    offset += length;
    return segment;
  });

  return (
    <div className="relative flex h-32 w-32 items-center justify-center">
      <svg
        className="absolute h-full w-full -rotate-90"
        viewBox="0 0 100 100"
        role="img"
        aria-label={
          total === 0
            ? 'No active incidents'
            : `Active incidents by severity: ${SEVERITY_ORDER.filter((s) => counts[s] > 0).map((s) => `${counts[s]} ${s}`).join(', ')}`
        }
      >
        <circle cx="50" cy="50" r={RADIUS} fill="none" stroke="hsl(var(--border))" strokeWidth="12" />
        {segments.map(({ sev, length, offset: segOffset }) => (
          <circle
            key={sev}
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            stroke={SEVERITY_STROKE[sev]}
            strokeWidth="12"
            strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
            strokeDashoffset={-segOffset}
            className="transition-[stroke-dashoffset] duration-slow ease-out"
          />
        ))}
      </svg>
      <div className="z-10 text-center">
        <p className="metric-value text-3xl">{total}</p>
        <p className="metric-label">Active</p>
      </div>
    </div>
  );
}
