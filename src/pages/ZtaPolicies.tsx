import { useState } from 'react';
import type React from 'react';
import { Lock, Network, User, Monitor, Database, Cpu, CheckCircle2, BookOpen, Activity } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { EmptyState } from '@/components/shared/EmptyState';
import { MetricValue } from '@/components/shared/NotConfigured';
import { Skeleton, TableSkeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { useZtaPolicies, useTrustPosture } from '@/hooks/useSecurityData';
import { useSetPolicyStatus, useCreatePolicy } from '@/hooks/useApi';
import { Button } from '@/components/ui/button';
import { CreatePanel, Field } from '@/components/shared/FormControls';
import { fieldClass } from '@/lib/formStyles';
import type { PolicyCreateRequest } from '@/types/api';
import { cn } from '@/lib/utils';
import { pageVariants, listVariants, cardVariants } from '@/lib/motion';
import type { PolicyType, PolicyStatus } from '@/types/security';

const typeConfig: Record<PolicyType, { label: string; icon: React.ElementType; tone: string }> = {
  network: { label: 'Network', icon: Network, tone: 'text-info bg-info-soft' },
  identity: { label: 'Identity', icon: User, tone: 'text-accent bg-primary-soft' },
  device: { label: 'Device', icon: Monitor, tone: 'text-warning bg-warning-soft' },
  data: { label: 'Data', icon: Database, tone: 'text-success bg-success-soft' },
  workload: { label: 'Workload', icon: Cpu, tone: 'text-primary bg-primary-soft' },
};

const statusConfig: Record<PolicyStatus, { label: string; variant: 'success' | 'destructive' | 'warning' }> = {
  enabled: { label: 'Enabled', variant: 'success' },
  disabled: { label: 'Disabled', variant: 'destructive' },
  pending: { label: 'Pending', variant: 'warning' },
};

/**
 * Zero-Trust policies.
 *
 * The four sub-score cards now show the mean of each trust component across
 * active sessions, computed by the ZTA engine from each session's stored
 * attributes. They were previously the literals 95 / 88 / 91 / 96, hardcoded in
 * this file while a real scoring engine ran on the server and was never read.
 *
 * The enable/disable switch persists through the API. It previously mutated
 * local component state only, so a policy could read "Disabled" in the UI while
 * remaining enabled everywhere else.
 */
export default function ZtaPolicies() {
  const reduced = useReducedMotion() ?? false;
  const { data: policies, isLoading } = useZtaPolicies();
  const { data: posture, isLoading: postureLoading } = useTrustPosture();
  const setStatus = useSetPolicyStatus();

  // Null until the list loads, so the header never claims "0 of 0" for a
  // request that has not answered yet.
  const activeCount = policies ? policies.filter((p) => p.status === 'enabled').length : null;
  const hasSessions = (posture?.sessionCount ?? 0) > 0;

  const subScores = [
    { key: 'identity', label: 'Identity', icon: User, value: posture?.identity ?? null },
    { key: 'device', label: 'Device', icon: Monitor, value: posture?.device ?? null },
    { key: 'behavior', label: 'Behaviour', icon: Activity, value: posture?.behavior ?? null },
    { key: 'network', label: 'Network', icon: Network, value: posture?.network ?? null },
  ] as const;

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Zero-Trust Policies"
        subtitle={
          policies
            ? `${activeCount} of ${policies.length} polic${policies.length === 1 ? 'y' : 'ies'} enabled`
            : 'Loading policies…'
        }
        actions={
          activeCount !== null && (
            <Badge variant="success" className="gap-1 text-xs font-semibold">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              {activeCount} active
            </Badge>
          )
        }
      />

      <CreatePanel label="New policy" title="Define a Zero-Trust policy">
        {(close) => <PolicyForm onDone={close} />}
      </CreatePanel>

      <div className="grid gap-6 xl:grid-cols-4">
        <SectionCard
          className="xl:col-span-1"
          title="Mean trust score"
          description="Across active sessions"
          bodyClassName="flex flex-col items-center gap-4 py-6"
        >
          {postureLoading ? (
            <Skeleton className="h-32 w-32 rounded-full" />
          ) : (
            <>
              <div className="relative flex h-32 w-32 items-center justify-center">
                <svg className="absolute h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="40" fill="none" stroke="hsl(var(--border))" strokeWidth="8" />
                  {/* Drawn only when there are sessions to average. */}
                  {posture?.total !== null && posture?.total !== undefined && (
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke={posture.total >= 75 ? 'hsl(var(--success))' : 'hsl(var(--warning))'}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray="251"
                      strokeDashoffset={251 - (251 * posture.total) / 100}
                      className="transition-all duration-slow ease-out"
                    />
                  )}
                </svg>
                <p className="metric-value text-3xl">
                  <MetricValue value={posture?.total ?? null} />
                </p>
              </div>

              <p className="text-center text-xs text-foreground-muted">
                {hasSessions
                  ? `Averaged over ${posture!.sessionCount} active session${posture!.sessionCount === 1 ? '' : 's'}`
                  : 'No active sessions to score'}
              </p>
            </>
          )}
        </SectionCard>

        <motion.div
          variants={listVariants(reduced)}
          initial="initial"
          animate="animate"
          className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:col-span-3"
        >
          {subScores.map(({ key, label, icon: Icon, value }) => (
            <motion.div key={key} variants={cardVariants(reduced)} className="surface-card flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="metric-label">{label}</p>
                <Icon className="h-4 w-4 shrink-0 text-foreground-subtle" aria-hidden="true" />
              </div>

              <p
                className={cn(
                  'metric-value',
                  value === null ? '' : value >= 80 ? 'text-success' : value >= 60 ? 'text-warning' : 'text-danger'
                )}
              >
                <MetricValue value={value} suffix={value === null ? '' : '%'} />
              </p>

              <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                {value !== null && (
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-slow ease-out',
                      value >= 80 ? 'bg-success' : value >= 60 ? 'bg-warning' : 'bg-danger'
                    )}
                    style={{ width: `${value}%` }}
                  />
                )}
              </div>
            </motion.div>
          ))}
        </motion.div>
      </div>

      {/*
        An empty state, not a "not connected" state. The scoring engine is real
        and running — it simply has no sessions to evaluate. Labelling this as an
        unavailable integration would be inaccurate in the opposite direction.
      */}
      {!postureLoading && !hasSessions && (
        <SectionCard bodyClassName="p-0">
          <EmptyState
            icon={Activity}
            title="No sessions to score"
            description="The Zero-Trust engine scores each active session from its identity, device, behaviour and network attributes. Scores appear here once users authenticate."
            className="py-12"
          />
        </SectionCard>
      )}

      <SectionCard
        title="Policy decision point"
        description="How the trust score is computed. The formula and weights are this project's own, inspired by NIST SP 800-207"
        bodyClassName="grid gap-4 lg:grid-cols-2"
      >
        <div className="space-y-3 text-xs leading-relaxed text-foreground-muted">
          <p>
            The policy decision point computes a trust score as a weighted sum of four signals derived from
            each session's stored attributes:
          </p>
          <code className="block rounded-md border border-border bg-surface-sunken px-3 py-2.5 text-center font-mono text-xs text-primary">
            T = 0.30·Identity + 0.25·Device + 0.25·Behaviour + 0.20·Network
          </code>
          <p>
            Identity decays with session age and loses points for missing MFA and for administrator accounts.
            Device reflects endpoint protection, disk encryption and patch level. Behaviour loses points for
            sign-ins outside working hours and drops to zero on travel above 900 km/h. Network scores by segment
            and IP reputation. No location or reputation service is connected, so real sign-ins never report
            travel speed or reputation; only sample sessions carry them.
          </p>
        </div>

        <div className="rounded-md border border-border bg-surface-sunken p-4">
          <div className="flex items-center gap-2 text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Weights are fixed</span>
          </div>
          {/*
            This screen intentionally offers no weight sliders. The version
            before this pass had them, but they re-weighted a set of hardcoded
            sub-scores, so dragging one changed a displayed number without
            affecting any policy decision. Threshold what-ifs belong on the
            evaluation tool, which runs against real sessions.
          */}
          <p className="mt-2 text-xs leading-relaxed text-foreground-muted">
            These weights are defined in the scoring engine and are the same ones applied to every session.
            To test how a different trust threshold would affect access, use the policy evaluation tool on
            the Anomaly Detection page — it runs against your live sessions and lists which would be denied.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-foreground-muted">
            The policies below are a register: enabling one records the decision, but CloudSentinel does not sit
            in front of your network and does not block traffic itself.
          </p>
        </div>
      </SectionCard>

      <SectionCard title="Policy rules" description="Policies your team has recorded, and whether each is switched on" bodyClassName="p-0">
        {isLoading ? (
          <TableSkeleton rows={4} />
        ) : !policies || policies.length === 0 ? (
          <EmptyState
            icon={Lock}
            title="No policies defined"
            description="Use “New policy” above to define one. No policies are pre-loaded."
            className="py-12"
          />
        ) : (
          <ul className="divide-y divide-border">
            {policies.map((policy) => {
              const config = typeConfig[policy.type] ?? {
                label: 'Policy',
                icon: Lock,
                tone: 'text-foreground-muted bg-surface-sunken',
              };
              const TypeIcon = config.icon;
              const status = statusConfig[policy.status] ?? statusConfig.pending;

              return (
                <li
                  key={policy.id}
                  className="flex flex-col justify-between gap-4 p-4 transition-colors duration-fast hover:bg-surface-sunken sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 gap-3">
                    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', config.tone)}>
                      <TypeIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">{policy.name}</p>
                        <Badge variant={status.variant} className="text-xs font-semibold">{status.label}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-foreground-muted">{policy.description}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-5 self-end sm:self-auto">
                    <dl className="flex gap-4 text-xs">
                      <div>
                        <dt className="metric-label">Rules</dt>
                        <dd className="mt-0.5 font-mono text-foreground">{policy.ruleCount}</dd>
                      </div>
                      <div>
                        <dt className="metric-label">Intended mode</dt>
                        <dd className="mt-0.5 font-mono capitalize text-foreground">{policy.enforcementMode}</dd>
                      </div>
                    </dl>

                    <Switch
                      checked={policy.status === 'enabled'}
                      disabled={setStatus.isPending}
                      aria-label={`${policy.status === 'enabled' ? 'Disable' : 'Enable'} ${policy.name}`}
                      onCheckedChange={(checked) =>
                        setStatus.mutate({ id: policy.id, status: checked ? 'enabled' : 'disabled' })
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </motion.div>
  );
}

function PolicyForm({ onDone }: { onDone: () => void }) {
  const create = useCreatePolicy();
  const [form, setForm] = useState<PolicyCreateRequest>({
    name: '',
    description: '',
    type: 'identity',
    enforcementMode: 'enforce',
    ruleCount: 1,
  });
  const set = <K extends keyof PolicyCreateRequest>(key: K, value: PolicyCreateRequest[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    create.mutate(form, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field id="policy-name" label="Name" className="sm:col-span-2">
        <input id="policy-name" required maxLength={120} className={fieldClass} value={form.name}
          onChange={(e) => set('name', e.target.value)} placeholder="Require MFA for admin access" />
      </Field>
      <Field id="policy-type" label="Type">
        <select id="policy-type" className={fieldClass} value={form.type}
          onChange={(e) => set('type', e.target.value as PolicyCreateRequest['type'])}>
          {Object.entries(typeConfig).map(([value, { label }]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </Field>
      <Field id="policy-mode" label="Intended mode">
        <select id="policy-mode" className={fieldClass} value={form.enforcementMode}
          onChange={(e) => set('enforcementMode', e.target.value as PolicyCreateRequest['enforcementMode'])}>
          <option value="enforce">Enforce</option>
          <option value="monitor">Monitor only</option>
        </select>
      </Field>
      <Field id="policy-description" label="Description" className="sm:col-span-2 lg:col-span-3">
        <input id="policy-description" required maxLength={500} className={fieldClass} value={form.description}
          onChange={(e) => set('description', e.target.value)} placeholder="What the policy allows or denies" />
      </Field>
      <Field id="policy-rules" label="Rules">
        <input id="policy-rules" type="number" min={0} max={1000} required className={fieldClass}
          value={form.ruleCount} onChange={(e) => set('ruleCount', Number(e.target.value))} />
      </Field>
      <div className="sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Creating…' : 'Create policy'}
        </Button>
      </div>
    </form>
  );
}
