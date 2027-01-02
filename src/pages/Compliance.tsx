import { useState } from 'react';
import {
  Award, SkipForward, CheckCircle2, AlertCircle, Clock, FileText, RefreshCw, Shield, CreditCard, HeartPulse,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useComplianceSummaries, useComplianceControls, useCreateComplianceControl } from '@/hooks/useApi';
import { CreatePanel, Field } from '@/components/shared/FormControls';
import { fieldClass } from '@/lib/formStyles';
import type { ComplianceControlCreateRequest } from '@/types/api';
import { formatDate, cn } from '@/lib/utils';
import { EmptyState } from '@/components/shared/EmptyState';
import { MetricValue } from '@/components/shared/NotConfigured';
import { TableSkeleton, Skeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { pageVariants, listVariants, cardVariants, useCardInteraction } from '@/lib/motion';
import type { ComplianceFramework } from '@/types/security';

/**
 * Framework metadata.
 *
 * These keys must match what the API returns. They previously read
 * `soc2 | iso | nist | gdpr` while the server returned
 * `soc2 | iso27001 | pci-dss | hipaa`, so three of the four lookups resolved to
 * undefined and the page crashed on `meta.shortName` — the `as keyof` cast in
 * the old code hid that from the type checker. The page subtitle also claimed
 * NIST CSF and GDPR coverage that the backend never had.
 */
const frameworkMeta: Record<ComplianceFramework, { shortName: string; icon: typeof FileText; tone: string }> = {
  soc2: { shortName: 'SOC 2 Type II', icon: FileText, tone: 'text-foreground-muted' },
  iso27001: { shortName: 'ISO/IEC 27001', icon: Shield, tone: 'text-foreground-muted' },
  'pci-dss': { shortName: 'PCI-DSS v4.0', icon: CreditCard, tone: 'text-foreground-muted' },
  hipaa: { shortName: 'HIPAA Security', icon: HeartPulse, tone: 'text-foreground-muted' },
};

const controlStatusConfig = {
  compliant: { icon: CheckCircle2, tone: 'text-foreground-muted' },
  'non-compliant': { icon: AlertCircle, tone: 'text-foreground-muted' },
  partial: { icon: Clock, tone: 'text-foreground-muted' },
  'not-applicable': { icon: SkipForward, tone: 'text-foreground-muted' },
} as const;

/**
 * Assessment outcome per framework. The API's field is named
 * `certificationStatus`, but nothing here is a certification — it is derived
 * from the control assessments recorded in this platform — so the labels say
 * exactly that.
 */
const certificationConfig = {
  certified: { label: 'All assessed controls compliant', variant: 'success' as const },
  'in-progress': { label: 'Partially compliant', variant: 'warning' as const },
  expired: { label: 'Non-compliant controls', variant: 'destructive' as const },
  'not-started': { label: 'Not assessed', variant: 'secondary' as const },
};

export default function Compliance() {
  const reduced = useReducedMotion() ?? false;
  const interaction = useCardInteraction();
  const { data: summaries, isLoading: summariesLoading, refetch: refetchSummaries, isFetching } = useComplianceSummaries();
  const { data: controls, isLoading: controlsLoading, refetch: refetchControls } = useComplianceControls();

  const [activeFramework, setActiveFramework] = useState<ComplianceFramework>('soc2');

  const filteredControls = (controls ?? []).filter((c) => c.framework === activeFramework);
  const currentSummary = summaries?.find((s) => s.framework === activeFramework);
  const hasAnyControls = (controls?.length ?? 0) > 0;

  const handleRefresh = () => {
    refetchSummaries();
    refetchControls();
  };

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Compliance"
        subtitle="Control assessments mapped to SOC 2, ISO 27001, PCI-DSS and HIPAA"
        actions={
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <motion.div
        variants={listVariants(reduced)}
        initial="initial"
        animate="animate"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {summariesLoading
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-card" />)
          : summaries?.map((fw) => {
              const meta = frameworkMeta[fw.framework];
              const cert = certificationConfig[fw.certificationStatus] ?? certificationConfig['not-started'];
              const isActive = activeFramework === fw.framework;
              const Icon = meta.icon;
              // No controls assessed means no score — not a zero.
              const score = fw.totalControls > 0 ? fw.overallScore : null;

              return (
                <motion.button
                  key={fw.framework}
                  type="button"
                  variants={cardVariants(reduced)}
                  {...interaction}
                  onClick={() => setActiveFramework(fw.framework)}
                  aria-pressed={isActive}
                  className={cn(
                    'surface-card flex items-center justify-between gap-3 p-4 text-left',
                    'transition-[border-color,box-shadow] duration-base ease-standard',
                    isActive ? 'border-primary ring-1 ring-primary' : 'hover:border-border-strong'
                  )}
                >
                  <div className="min-w-0 space-y-1.5">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Icon className={cn('h-3.5 w-3.5 shrink-0', meta.tone)} aria-hidden="true" />
                      {meta.shortName}
                    </p>
                    <p className="text-xs text-foreground-muted">
                      {fw.totalControls} control{fw.totalControls === 1 ? '' : 's'} assessed
                    </p>
                    {fw.totalControls > 0 && (
                      <Badge variant={cert.variant} className="text-xs font-semibold">{cert.label}</Badge>
                    )}
                  </div>

                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                    <svg className="absolute h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                      <circle cx="50" cy="50" r="40" fill="none" stroke="hsl(var(--border))" strokeWidth="10" />
                      {score !== null && (
                        <circle
                          cx="50" cy="50" r="40" fill="none"
                          stroke="hsl(var(--primary))"
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray="251"
                          strokeDashoffset={251 - (251 * score) / 100}
                          className="transition-[stroke-dashoffset] duration-slow ease-out"
                        />
                      )}
                    </svg>
                    <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                      <MetricValue value={score} />
                    </span>
                  </div>
                </motion.button>
              );
            })}
      </motion.div>

      <CreatePanel label="Record assessment" title="Record a control assessment">
        {(close) => <ControlForm framework={activeFramework} onDone={close} />}
      </CreatePanel>

      {!controlsLoading && !hasAnyControls ? (
        <SectionCard bodyClassName="p-0">
          <EmptyState
            icon={Award}
            title="No control assessments recorded"
            description="Compliance scores are computed from the control assessments you record with “Record assessment” above. Nothing is pre-loaded, so every framework starts unassessed."
            className="py-14"
          />
        </SectionCard>
      ) : (
        currentSummary && (
          <Tabs defaultValue="controls" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <Award className="h-4 w-4 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-foreground">{currentSummary.displayName}</p>
                  <p className="text-xs text-foreground-muted">
                    {currentSummary.totalControls} control{currentSummary.totalControls === 1 ? '' : 's'} assessed
                    {currentSummary.lastAudit && ` · last assessed ${formatDate(currentSummary.lastAudit)}`}
                  </p>
                </div>
              </div>
              <TabsList>
                <TabsTrigger value="controls" className="text-xs font-semibold">Controls</TabsTrigger>
                <TabsTrigger value="summary" className="text-xs font-semibold">Summary</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="controls">
              <SectionCard bodyClassName="p-0">
                {controlsLoading ? (
                  <TableSkeleton rows={4} />
                ) : filteredControls.length === 0 ? (
                  <EmptyState
                    icon={Award}
                    title={`No ${frameworkMeta[activeFramework].shortName} controls assessed`}
                    description="Use “Record assessment” above to add one for this framework."
                    className="py-12"
                  />
                ) : (
                  <div className="scroll-x">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="w-10">Status</TableHead>
                          <TableHead>Control</TableHead>
                          <TableHead className="hidden md:table-cell">Evidence</TableHead>
                          <TableHead>Score</TableHead>
                          <TableHead className="hidden lg:table-cell">Last assessed</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredControls.map((control) => {
                          const sc = controlStatusConfig[control.status] ?? controlStatusConfig['not-applicable'];
                          const StatusIcon = sc.icon;
                          return (
                            <TableRow key={control.id}>
                              <TableCell>
                                <StatusIcon className={cn('h-4 w-4', sc.tone)} aria-label={control.status} />
                              </TableCell>
                              <TableCell>
                                {/* controlName, not `control.title` — the API has never sent a `title` field. */}
                                <p className="text-sm font-semibold text-foreground">{control.controlName}</p>
                                <p className="mt-0.5 font-mono text-xs text-foreground-muted">{control.controlId}</p>
                              </TableCell>
                              <TableCell className="hidden max-w-md text-xs leading-relaxed text-foreground-muted md:table-cell">
                                <MetricValue value={control.evidence || null} />
                              </TableCell>
                              <TableCell className="font-mono text-xs font-semibold text-foreground">
                                {control.score}/{control.maxScore}
                              </TableCell>
                              <TableCell className="hidden font-mono text-xs text-foreground-muted lg:table-cell">
                                {control.lastAssessed ? formatDate(control.lastAssessed) : '—'}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </SectionCard>
            </TabsContent>

            <TabsContent value="summary">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Compliant', value: currentSummary.compliant, icon: CheckCircle2, tone: 'text-foreground-muted' },
                  { label: 'Non-compliant', value: currentSummary.nonCompliant, icon: AlertCircle, tone: 'text-foreground-muted' },
                  { label: 'Partial', value: currentSummary.partial, icon: Clock, tone: 'text-foreground-muted' },
                  { label: 'Not applicable', value: currentSummary.notApplicable, icon: SkipForward, tone: 'text-foreground-muted' },
                ].map(({ label, value, icon: Icon, tone }) => (
                  <div key={label} className="surface-card flex items-center justify-between gap-3 p-4">
                    <div>
                      <p className="metric-label">{label}</p>
                      <p className="metric-value mt-1.5">{value}</p>
                    </div>
                    <span className={cn('flex h-10 w-10 items-center justify-center rounded-lg', tone)}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                ))}
              </div>
            </TabsContent>
          </Tabs>
        )
      )}
    </motion.div>
  );
}

function ControlForm({
  framework,
  onDone,
}: {
  framework: ComplianceFramework;
  onDone: () => void;
}) {
  const create = useCreateComplianceControl();
  const [form, setForm] = useState<ComplianceControlCreateRequest>({
    framework,
    controlId: '',
    controlName: '',
    category: '',
    status: 'compliant',
    score: 100,
    maxScore: 100,
    evidence: '',
  });
  const set = <K extends keyof ComplianceControlCreateRequest>(key: K, value: ComplianceControlCreateRequest[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    create.mutate(
      { ...form, evidence: form.evidence?.trim() || undefined },
      { onSuccess: onDone }
    );
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field id="ctl-framework" label="Framework">
        <select id="ctl-framework" className={fieldClass} value={form.framework}
          onChange={(e) => set('framework', e.target.value as ComplianceFramework)}>
          {Object.entries(frameworkMeta).map(([value, { shortName }]) => (
            <option key={value} value={value}>{shortName}</option>
          ))}
        </select>
      </Field>
      <Field id="ctl-id" label="Control ID">
        <input id="ctl-id" required maxLength={40} className={`${fieldClass} font-mono`} value={form.controlId}
          onChange={(e) => set('controlId', e.target.value)} placeholder="CC6.1" />
      </Field>
      <Field id="ctl-name" label="Control name" className="sm:col-span-2">
        <input id="ctl-name" required maxLength={200} className={fieldClass} value={form.controlName}
          onChange={(e) => set('controlName', e.target.value)} placeholder="Logical access security" />
      </Field>
      <Field id="ctl-category" label="Category">
        <input id="ctl-category" required maxLength={80} className={fieldClass} value={form.category}
          onChange={(e) => set('category', e.target.value)} placeholder="Access control" />
      </Field>
      <Field id="ctl-status" label="Outcome">
        <select id="ctl-status" className={fieldClass} value={form.status}
          onChange={(e) => set('status', e.target.value as ComplianceControlCreateRequest['status'])}>
          <option value="compliant">Compliant</option>
          <option value="partial">Partial</option>
          <option value="non-compliant">Non-compliant</option>
          <option value="not-applicable">Not applicable</option>
        </select>
      </Field>
      <Field id="ctl-score" label="Score">
        <input id="ctl-score" type="number" min={0} max={form.maxScore} required className={fieldClass}
          value={form.score} onChange={(e) => set('score', Number(e.target.value))} />
      </Field>
      <Field id="ctl-max" label="Out of">
        <input id="ctl-max" type="number" min={1} required className={fieldClass}
          value={form.maxScore} onChange={(e) => set('maxScore', Number(e.target.value))} />
      </Field>
      <Field id="ctl-evidence" label="Evidence (optional)" className="sm:col-span-2 lg:col-span-4">
        <input id="ctl-evidence" maxLength={2000} className={fieldClass} value={form.evidence}
          onChange={(e) => set('evidence', e.target.value)} placeholder="What was checked, and where the evidence lives" />
      </Field>
      <div className="sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Recording…' : 'Record assessment'}
        </Button>
      </div>
    </form>
  );
}
