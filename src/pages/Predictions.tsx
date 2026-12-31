import { useState } from 'react';
import { Brain, RefreshCw, Database, Play, Info, ShieldQuestion } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  usePredictions,
  useOutcomeTally,
  useReviewFinding,
  useHeuristicAssessment,
  useSimulatePolicy,
  useZtaPoliciesList,
} from '@/hooks/useApi';
import { formatRelativeTime, cn } from '@/lib/utils';
import { EmptyState } from '@/components/shared/EmptyState';
import { MetricValue } from '@/components/shared/NotConfigured';
import { TableSkeleton, Skeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { StatCard } from '@/components/shared/StatCard';
import { pageVariants, listVariants } from '@/lib/motion';

const severityTone: Record<string, string> = {
  High: 'bg-severity-high-soft text-severity-high border-severity-high/25',
  Medium: 'bg-severity-medium-soft text-severity-medium border-severity-medium/25',
  Low: 'bg-severity-low-soft text-severity-low border-severity-low/25',
};

/**
 * Anomaly detection.
 *
 * This module is a rule-based heuristic scorer, and says so on the page. It is
 * not a trained model, and the UI no longer claims one: the previous version
 * displayed "Model Precision 98.2% / Recall 97.6% / F1 0.979, calculated over
 * last 5,000 ingestions" as hardcoded strings, alongside a confusion matrix
 * built from fixed counts (42, 3, 110, 1) added to whatever was in the database.
 *
 * Precision and recall need ground-truth labels for both positives and
 * negatives. This platform has neither, so those figures are gone rather than
 * recomputed — what is shown instead is the live component breakdown and the
 * tally of findings a human has actually reviewed.
 */
export default function Predictions() {
  const reduced = useReducedMotion() ?? false;
  const { data: findings, isLoading, refetch, isFetching } = usePredictions();
  const { data: tally, isLoading: tallyLoading } = useOutcomeTally();
  // Null (rendered "—") until the request answers; never a stand-in zero.
  const { data: assessment, isLoading: assessmentLoading } = useHeuristicAssessment();
  const { data: policies } = useZtaPoliciesList();
  const simulate = useSimulatePolicy();
  const review = useReviewFinding();

  const [minTrustScore, setMinTrustScore] = useState('75');
  const [policyId, setPolicyId] = useState('');

  const selectedPolicy = policyId || policies?.[0]?.id || '';

  const handleEvaluate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPolicy) return;
    simulate.mutate({
      policyId: selectedPolicy,
      parameters: { minTrustScore: parseFloat(minTrustScore) },
    });
  };

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Anomaly Detection"
        subtitle="Rule-based heuristic scoring over active sessions and ingested threats"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {/* Stated once, prominently: this is not machine learning. */}
      <div
        className="flex items-start gap-3 rounded-card border border-info/25 bg-info-soft px-4 py-3 text-xs text-info"
        role="note"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="leading-relaxed">
          <span className="font-semibold">This is a heuristic scorer, not a trained model.</span>{' '}
          Findings come from documented rules with fixed weights applied to telemetry this platform holds.
          There is no training set, so precision, recall and F1 are not reported — computing them would
          require ground-truth labels the platform does not have.
        </p>
      </div>

      <motion.div
        variants={listVariants(reduced)}
        initial="initial"
        animate="animate"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <StatCard
          title="Findings recorded"
          value={tally ? tally.total : null}
          icon={Database}
          accent="primary"
          loading={isLoading}
          hint="All findings so far"
        />
        <StatCard
          title="Reviewed"
          value={tally ? tally.reviewed : null}
          icon={Brain}
          accent="accent"
          loading={tallyLoading}
          hint="Findings with a recorded outcome"
        />
        <StatCard
          title="Agreement rate"
          value={tally?.agreementRate ?? null}
          suffix="%"
          icon={Brain}
          accent="success"
          loading={tallyLoading}
          hint="Shown once findings are reviewed"
        />
        <StatCard
          title="Current score"
          value={assessment?.available ? assessment.score : null}
          icon={ShieldQuestion}
          accent="warning"
          loading={assessmentLoading}
          hint={assessment?.available ? 'Live heuristic score' : 'No telemetry to score'}
        />
      </motion.div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Live derivation — shows exactly how the score was produced. */}
        <SectionCard
          title="Score derivation"
          description="Every component and weight behind the current score"
          bodyClassName="space-y-4"
        >
          {assessmentLoading ? (
            <Skeleton className="h-40" />
          ) : !assessment?.available ? (
            <EmptyState
              icon={ShieldQuestion}
              title="Nothing to score"
              description={assessment?.reason ?? 'No active sessions or threats.'}
              className="py-8"
            />
          ) : (
            <>
              <div className="space-y-3">
                {(['identity', 'network', 'data'] as const).map((key) => (
                  <div key={key} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-medium capitalize text-foreground">{key}</span>
                      <span className="font-mono tabular-nums text-foreground-muted">
                        {assessment.components[key]} × {assessment.weights[key]}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-slow ease-out"
                        style={{ width: `${assessment.components[key]}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-md border border-border bg-surface-sunken p-3 text-xs leading-relaxed text-foreground-muted">
                Computed over {assessment.inputs.activeSessions} active session
                {assessment.inputs.activeSessions === 1 ? '' : 's'} and {assessment.inputs.activeThreats} active
                threat{assessment.inputs.activeThreats === 1 ? '' : 's'}.
                {assessment.finding
                  ? ` Dominant component: ${assessment.finding.dominantComponent}.`
                  : ' Below the reporting threshold, so no finding was raised.'}
              </div>
            </>
          )}
        </SectionCard>

        {/* Real policy evaluation against real sessions. */}
        <SectionCard
          className="xl:col-span-2"
          title="Policy evaluation"
          description="Applies a trust-score threshold to every active session and reports which would be denied"
          bodyClassName="space-y-4"
        >
          <form onSubmit={handleEvaluate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1.5">
              <label htmlFor="policy-select" className="metric-label block">Policy</label>
              <select
                id="policy-select"
                value={selectedPolicy}
                onChange={(e) => setPolicyId(e.target.value)}
                className="w-full rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs text-foreground"
              >
                {!policies || policies.length === 0 ? (
                  <option value="">No policies defined</option>
                ) : (
                  policies.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5 sm:w-40">
              <label htmlFor="min-trust" className="metric-label block">Minimum trust score</label>
              <input
                id="min-trust"
                type="number"
                min={0}
                max={100}
                required
                value={minTrustScore}
                onChange={(e) => setMinTrustScore(e.target.value)}
                className="w-full rounded-md border border-border bg-surface-sunken px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>

            <Button type="submit" disabled={simulate.isPending || !selectedPolicy} className="gap-1.5">
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {simulate.isPending ? 'Evaluating…' : 'Evaluate'}
            </Button>
          </form>

          {simulate.data && (
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-xs text-foreground">
                <span className="font-semibold">{simulate.data.sessionsDenied}</span> of{' '}
                <span className="font-semibold">{simulate.data.sessionsEvaluated}</span> active session
                {simulate.data.sessionsEvaluated === 1 ? '' : 's'} would be denied at trust score ≥{' '}
                {simulate.data.minTrustScore}.
              </p>

              {simulate.data.deniedSessions.length > 0 && (
                <div className="scroll-x rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Session</TableHead>
                        <TableHead>Trust</TableHead>
                        <TableHead className="hidden sm:table-cell">Identity</TableHead>
                        <TableHead className="hidden sm:table-cell">Device</TableHead>
                        <TableHead className="hidden md:table-cell">Behaviour</TableHead>
                        <TableHead className="hidden md:table-cell">Network</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {simulate.data.deniedSessions.map((s) => (
                        <TableRow key={s.sessionId}>
                          <TableCell className="text-xs font-medium text-foreground">{s.username}</TableCell>
                          <TableCell className="font-mono text-xs font-bold text-danger">{s.trustScore}</TableCell>
                          <TableCell className="hidden font-mono text-xs text-foreground-muted sm:table-cell">{s.subScores.identity}</TableCell>
                          <TableCell className="hidden font-mono text-xs text-foreground-muted sm:table-cell">{s.subScores.device}</TableCell>
                          <TableCell className="hidden font-mono text-xs text-foreground-muted md:table-cell">{s.subScores.behavior}</TableCell>
                          <TableCell className="hidden font-mono text-xs text-foreground-muted md:table-cell">{s.subScores.network}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Finding log"
        description="Findings raised by the heuristic scorer, newest first"
        bodyClassName="p-0"
      >
        {isLoading ? (
          <TableSkeleton rows={4} />
        ) : !findings || findings.length === 0 ? (
          <EmptyState
            icon={Brain}
            title="No findings recorded"
            description="The scorer raises a finding only when live telemetry crosses the reporting threshold."
            className="py-12"
          />
        ) : (
          <div className="scroll-x">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Detected</TableHead>
                  <TableHead>Finding</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead className="hidden md:table-cell">Recommended action</TableHead>
                  <TableHead className="hidden lg:table-cell">Scorer</TableHead>
                  <TableHead className="action-cell !text-left">Your review</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {findings.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-mono text-xs text-foreground-muted">
                      {formatRelativeTime(f.timestamp)}
                    </TableCell>
                    <TableCell className="text-sm font-medium text-foreground">{f.threatType}</TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          'rounded-sm border px-2 py-0.5 text-xs font-bold',
                          severityTone[f.predictedSeverity]
                        )}
                      >
                        {f.predictedSeverity}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-bold text-foreground">
                      <MetricValue value={f.confidence} />
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-foreground-muted md:table-cell">
                      {f.actionTaken}
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-foreground-subtle lg:table-cell">
                      {f.scorerVersion}
                    </TableCell>
                    <TableCell className="action-cell !text-left">
                      {f.actualOutcome === 'Pending' ? (
                        <div className="flex flex-col gap-1.5 sm:flex-row">
                          {([['Matched', 'Correct'], ['Mismatched', 'False alarm']] as const).map(([outcome, label]) => (
                            <Button key={outcome} variant="outline" size="sm" className="h-7 whitespace-nowrap px-2 text-xs"
                              aria-label={`Mark “${f.threatType}” as ${label.toLowerCase()}`}
                              disabled={review.isPending} onClick={() => review.mutate({ id: f.id, outcome })}>
                              {label}
                            </Button>
                          ))}
                        </div>
                      ) : <div className="flex items-center gap-1.5"><Badge
                        variant={
                          f.actualOutcome === 'Matched'
                            ? 'success'
                            : 'destructive'
                        }
                        className="text-xs font-semibold"
                      >
                        {f.actualOutcome === 'Matched' ? 'Correct' : 'False alarm'}
                      </Badge>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={review.isPending}
                        aria-label={`Undo review of “${f.threatType}”`}
                        onClick={() => review.mutate({ id: f.id, outcome: 'Pending' })}>
                        Undo
                      </Button></div>}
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
