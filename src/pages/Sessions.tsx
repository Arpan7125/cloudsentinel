import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, Users, Ban, X } from 'lucide-react';
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSessions, useRevokeSession, useDevicePostureStatus, useDemoStatus } from '@/hooks/useApi';
import { currentSessionId } from '@/lib/session';
import { formatRelativeTime, cn } from '@/lib/utils';
import { EmptyState } from '@/components/shared/EmptyState';
import { MetricValue } from '@/components/shared/NotConfigured';
import { TableSkeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { StatCard } from '@/components/shared/StatCard';
import { pageVariants, listVariants, alertVariants } from '@/lib/motion';

/**
 * Zero-Trust sessions.
 *
 * Every score on this page comes from the ZTA engine's weighted evaluation of
 * the session's own attributes — this is the one module that was genuinely
 * computed before this pass, and it stays that way.
 */
export default function Sessions() {
  const reduced = useReducedMotion() ?? false;
  const { data: sessions, isLoading, isError, refetch, isFetching } = useSessions();
  const revoke = useRevokeSession();
  const { data: postureIntegration } = useDevicePostureStatus();
  const { data: demo } = useDemoStatus();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const ownId = currentSessionId();

  // The detail panel opens below the table, often out of view.
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedId) detailRef.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [selectedId, reduced]);

  const handleRevoke = (id: string) => {
    if (id === ownId && !window.confirm(
      demo?.enabled
        ? 'This is your own session. Revoking it signs you out and deletes your demo copy. Continue?'
        : 'This is your own session. Revoking it signs you out. Continue?'
    )) return;
    revoke.mutate(id);
  };

  const selectedSession = sessions?.find((s) => s.id === selectedId) ?? null;

  const active = (sessions ?? []).filter((s) => s.status === 'active');
  // Averaging an empty set would report a trust score for zero sessions.
  const avgTrust = active.length > 0
    ? Math.round(active.reduce((acc, s) => acc + s.trustScore, 0) / active.length)
    : null;
  // Counts are null until the list has loaded, so a failed request shows "—"
  // rather than a confident zero.
  const activeCount = sessions ? active.length : null;
  const compliant = sessions ? active.filter((s) => s.deviceStatus === 'compliant').length : null;
  const highRisk = sessions ? active.filter((s) => s.trustScore < 60).length : null;

  const trustTone = (score: number) =>
    score >= 80 ? 'text-success' : score >= 50 ? 'text-warning' : 'text-danger';

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Zero-Trust Sessions"
        subtitle="Continuous trust evaluation across active sessions"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <motion.div
        variants={listVariants(reduced)}
        initial="initial"
        animate="animate"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <StatCard
          title="Active sessions"
          value={activeCount}
          icon={Users}
          accent="primary"
          loading={isLoading}
          hint="Currently under evaluation"
        />
        <StatCard
          title="Mean trust score"
          value={avgTrust}
          icon={ShieldCheck}
          accent="success"
          loading={isLoading}
          hint="Across active sessions"
        />
        <StatCard
          title="Compliant devices"
          value={compliant}
          icon={ShieldCheck}
          accent="accent"
          loading={isLoading}
          hint="Device posture reported as compliant"
        />
        <StatCard
          title="High risk"
          value={highRisk}
          icon={ShieldAlert}
          accent="danger"
          loading={isLoading}
          hint="Trust score below 60"
        />
      </motion.div>

      <div
        className="flex items-start gap-3 rounded-card border border-info/25 bg-info-soft px-4 py-3 text-xs text-info"
        role="note"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {demo?.enabled ? (
          <p className="leading-relaxed">
            Your own session is real. The sessions of the “.sample” users are invented so there is something to
            compare. All of them are scored by the same engine, which never counts a device or second factor it has no
            report of, so your own score is low.
          </p>
        ) : (
        <p className="leading-relaxed">
          Sessions record only what the server can verify. MFA counts only when the sign-in included a valid
          authenticator code (set it up under Account security). Device posture — endpoint protection, disk
          encryption, patch level — counts only once the device agent on the signed-in machine reports it
          {postureIntegration && !postureIntegration.configured
            ? '; the agent is not enabled on this server (set DEVICE_POSTURE_SECRET)'
            : ' (scripts/device-posture-agent.mjs)'}
          . Until then an unverified device earns no device trust. Location stays empty because no geolocation
          service is connected.
        </p>
        )}
      </div>

      <SectionCard
        title="Session inventory"
        description="Trust scores recomputed by the Zero-Trust engine every 30 seconds"
        bodyClassName="p-0"
      >
        {isLoading ? (
          <TableSkeleton rows={5} />
        ) : isError ? (
          <EmptyState
            icon={Users}
            title="Could not load sessions"
            description="The API did not respond. Check that the server is running, then refresh."
            className="py-12"
          />
        ) : !sessions || sessions.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No sessions recorded"
            description="Each sign-in opens a session here, scored by the Zero-Trust engine. None are pre-populated."
            className="py-12"
          />
        ) : (
          <div className="scroll-x">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>User</TableHead>
                  <TableHead>Trust</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Device</TableHead>
                  <TableHead className="hidden lg:table-cell">MFA</TableHead>
                  <TableHead className="hidden lg:table-cell">Location</TableHead>
                  <TableHead className="action-cell">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessions.map((session) => (
                  <TableRow
                    key={session.id}
                    onClick={() => setSelectedId(session.id === selectedId ? null : session.id)}
                    className="cursor-pointer"
                  >
                    <TableCell>
                      <button type="button" aria-expanded={session.id === selectedId}
                        className="text-left text-sm font-semibold text-foreground hover:underline">
                        {session.username}
                      </button>
                      {session.id === ownId && <span className="ml-2 text-xs text-foreground-muted">(you)</span>}
                      <p className="mt-0.5 font-mono text-xs text-foreground-muted">{session.ipAddress}</p>
                    </TableCell>

                    <TableCell>
                      <span className={cn('font-mono text-sm font-bold tabular-nums', trustTone(session.trustScore))}>
                        {session.trustScore}
                      </span>
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant={session.status === 'active' ? 'success' : 'secondary'}
                        className="text-xs font-semibold capitalize"
                      >
                        {session.status}
                      </Badge>
                    </TableCell>

                    <TableCell className="hidden md:table-cell">
                      <Badge
                        variant={session.deviceStatus === 'compliant' ? 'success' : 'destructive'}
                        className="text-xs font-semibold"
                      >
                        {session.deviceStatus}
                      </Badge>
                    </TableCell>

                    <TableCell className="hidden text-xs text-foreground-muted lg:table-cell">
                      {session.mfaStatus}
                    </TableCell>

                    <TableCell className="hidden text-xs text-foreground-muted lg:table-cell">
                      <MetricValue value={session.location} />
                    </TableCell>

                    <TableCell className="action-cell">
                      {session.status === 'active' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5"
                          disabled={revoke.isPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRevoke(session.id);
                          }}
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          Revoke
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

      <AnimatePresence>
        {selectedSession && (
          <motion.div
            ref={detailRef}
            variants={alertVariants(reduced)}
            initial="initial"
            animate="animate"
            exit="exit"
            className="surface-card p-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-foreground">{selectedSession.username}</h3>
                <p className="mt-0.5 text-sm text-foreground-muted">{selectedSession.email}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedId(null)} aria-label="Close session detail">
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-[auto_1fr]">
              <div className="flex flex-col items-center gap-2">
                <div className="relative flex h-28 w-28 items-center justify-center">
                  <svg className="absolute h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r="40" fill="none" stroke="hsl(var(--border))" strokeWidth="8" />
                    <circle
                      cx="50" cy="50" r="40" fill="none"
                      stroke={
                        selectedSession.trustScore >= 80
                          ? 'hsl(var(--success))'
                          : selectedSession.trustScore >= 50
                            ? 'hsl(var(--warning))'
                            : 'hsl(var(--danger))'
                      }
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray="251"
                      strokeDashoffset={251 - (251 * selectedSession.trustScore) / 100}
                      className="transition-all duration-slow ease-out"
                    />
                  </svg>
                  <span className={cn('metric-value text-2xl', trustTone(selectedSession.trustScore))}>
                    {selectedSession.trustScore}
                  </span>
                </div>
                <p className="metric-label">Trust score</p>
              </div>

              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Identity', selectedSession.subScores?.identity],
                  ['Device', selectedSession.subScores?.device],
                  ['Behaviour', selectedSession.subScores?.behavior],
                  ['Network', selectedSession.subScores?.network],
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <dt className="metric-label">{label}</dt>
                    <dd className="metric-value mt-1 text-xl">
                      <MetricValue value={value as number | null} />
                    </dd>
                  </div>
                ))}

                <div className="sm:col-span-2 lg:col-span-4">
                  <dt className="metric-label">Device posture</dt>
                  <dd className="mt-1 text-xs text-foreground-muted">
                    {selectedSession.devicePosture
                      ? `Reported by ${selectedSession.devicePosture.source}`
                        + (selectedSession.devicePosture.hostname ? ` on ${selectedSession.devicePosture.hostname}` : '')
                        + ` ${formatRelativeTime(selectedSession.devicePosture.reportedAt)}: endpoint protection `
                        + `${selectedSession.edrActive ? 'active' : 'not active'}, disk `
                        + `${selectedSession.diskEncrypted ? 'encrypted' : 'not encrypted or unverified'}, patches `
                        + selectedSession.osPatch
                      : 'Not reported — no device agent has reported for this session.'}
                  </dd>
                </div>

                <div className="sm:col-span-2 lg:col-span-4">
                  <dt className="metric-label">Session started</dt>
                  <dd className="mt-1 font-mono text-xs text-foreground-muted">
                    {formatRelativeTime(selectedSession.createdAt)}
                  </dd>
                </div>
              </dl>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
