import {
  ShieldAlert, Lock, BadgeCheck, KeyRound, Activity, Clock, ClipboardCheck, UserRound, type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { StatCard } from '@/components/shared/StatCard';
import { ThreatChart } from '@/components/shared/ThreatChart';
import { SeverityBadge } from '@/components/shared/SeverityBadge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TrustBar, TrustParts } from '@/components/shared/TrustBar';
import { pointsOf } from '@/lib/trust';
import { useOverviewStats, useThreatTimeline, useActivityEvents, useTrustPosture } from '@/hooks/useSecurityData';
import { formatRelativeTime } from '@/lib/utils';
import { MetricValue } from '@/components/shared/NotConfigured';
import { EmptyState } from '@/components/shared/EmptyState';
import { Skeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { pageVariants, listVariants } from '@/lib/motion';
import type { ActivityEvent } from '@/types/security';

const eventTypeIcon: Record<ActivityEvent['type'], LucideIcon> = {
  threat: ShieldAlert,
  policy: Lock,
  attestation: BadgeCheck,
  compliance: ClipboardCheck,
  pqc: KeyRound,
  user: UserRound,
};

/**
 * Security overview.
 *
 * Metrics that the platform cannot measure arrive as null and render as "—"
 * with the trend row hidden. The KPI deltas were previously hardcoded to -12,
 * 0, +3 and +5 regardless of what the data said; only the threat delta has a
 * real prior period to compare against, and it is suppressed until the database
 * holds 48 hours of history.
 */
export default function Overview() {
  const reduced = useReducedMotion() ?? false;
  const { data: stats, isLoading: statsLoading } = useOverviewStats();
  const { data: timeline, isLoading: timelineLoading } = useThreatTimeline();
  const { data: events, isLoading: eventsLoading } = useActivityEvents();

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Overview"
        subtitle="Findings, policies and trust, as they stand now"
      />

      <motion.div
        variants={listVariants(reduced)}
        initial="initial"
        animate="animate"
        className="stat-row sm:grid-cols-2 xl:grid-cols-4"
      >
        <StatCard
          id="stat-active-threats"
          title="Active threats"
          value={stats?.activeThreats ?? null}
          change={stats?.activeThreatsChange}
          loading={statsLoading}
          hint="Needs 48h of history for a trend"
        />
        <StatCard
          id="stat-policies-enforced"
          title="Policies enabled"
          value={stats?.policiesEnforced ?? null}
          loading={statsLoading}
          hint="Recorded policies switched on"
        />
        <StatCard
          id="stat-attestation-health"
          title="Attestation health"
          value={stats?.attestationHealth ?? null}
          suffix="%"
          loading={statsLoading}
          hint="Not available: no attestation client"
        />
        <StatCard
          id="stat-pqc-coverage"
          title="PQC migration"
          value={stats?.pqcCoverage ?? null}
          suffix="%"
          loading={statsLoading}
          hint="Across services you have registered"
        />
      </motion.div>

      <div className="grid gap-6 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          title="Threat activity"
          description="Ingested incidents over the past 7 days, by severity"
        >
          {timelineLoading ? (
            <Skeleton className="h-64" />
          ) : !timeline || timeline.every((d) => d.critical + d.high + d.medium + d.low === 0) ? (
            <EmptyState
              icon={Activity}
              title="No incidents in the last 7 days"
              description="The chart fills in as connected cloud sources post events."
              className="py-14"
            />
          ) : (
            <div className="h-64">
              <ThreatChart data={timeline} />
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Recent activity"
          description="Threat detections and audited actions"
          bodyClassName="p-0"
        >
          <ScrollArea className="h-72 px-4">
            {eventsLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : !events || events.length === 0 ? (
              <EmptyState
                icon={Clock}
                title="No activity yet"
                description="Detections and audited actions appear here as they happen."
                className="py-12"
              />
            ) : (
              <ul className="divide-y divide-border">
                {events.map((event) => (
                  <li key={event.id} className="flex gap-3 py-3.5">
                    {(() => {
                      const Icon = eventTypeIcon[event.type] ?? Activity;
                      return (
                        <span
                          className={
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border '
                            + (event.type === 'threat' ? 'bg-danger-soft text-danger' : 'bg-surface-sunken text-foreground-muted')
                          }
                          aria-hidden="true"
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                      );
                    })()}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug text-foreground">{event.message}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        {event.severity && <SeverityBadge severity={event.severity} showDot={false} />}
                        <time className="font-mono text-xs text-foreground-subtle" dateTime={event.timestamp}>
                          {formatRelativeTime(event.timestamp)}
                        </time>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </ScrollArea>
        </SectionCard>
      </div>

      <MeanTrust />
    </motion.div>
  );
}

/** The mean trust score, with a way to the page that weighs each session. */
function MeanTrust() {
  const { data: posture } = useTrustPosture();
  const { identity, device, behavior, network, total } = posture ?? {};
  const points = identity != null && device != null && behavior != null && network != null
    ? pointsOf({ identity, device, behavior, network })
    : null;

  return (
    <SectionCard title="Trust" description="Mean score of the active sessions, out of 100. The tick marks the high-risk line.">
      <div className="grid items-center gap-x-10 gap-y-5 md:grid-cols-[auto_minmax(0,1fr)_16rem]">
        <p className="metric-value text-5xl"><MetricValue value={total ?? null} /></p>
        <div className="min-w-0">
          {points && <TrustBar points={points} className="h-4" />}
          <p className="mt-4 text-sm text-foreground-muted">
            Over {posture?.sessionCount ?? '—'} active session{posture?.sessionCount === 1 ? '' : 's'}.{' '}
            <Link to="/sessions" className="font-medium text-primary underline underline-offset-4">Weigh each session</Link>
          </p>
        </div>
        {points && <TrustParts points={points} />}
      </div>
    </SectionCard>
  );
}
