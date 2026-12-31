import { useState } from 'react';
import { Cpu, ShieldCheck, ShieldAlert, RefreshCw, ShieldQuestion, Info } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useWorkloads, useVerifyAttestation, useAttestationIntegration, useRegisterWorkload } from '@/hooks/useApi';
import { CreatePanel, Field } from '@/components/shared/FormControls';
import { fieldClass } from '@/lib/formStyles';
import type { WorkloadCreateRequest } from '@/types/api';
import { formatRelativeTime, providerLabel } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/shared/EmptyState';
import { NotConfigured, MetricValue } from '@/components/shared/NotConfigured';
import { TableSkeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { StatCard } from '@/components/shared/StatCard';
import { listVariants, pageVariants } from '@/lib/motion';

/**
 * TEE workload directory.
 *
 * The "Verify Quote" action asks the server to attest a workload and shows
 * whatever the server actually returns. It previously ran a scripted console
 * that printed `[RESOLVER] Querying hardware Platform Certificate Authority
 * (EPID)` and `[TPM] Challenging Quote Signature` — neither of which happened —
 * and then declared PASS or FAIL by string-comparing two database columns.
 * Without a connected attestation provider there is no verdict to show, and
 * this page says exactly that.
 */
export default function Workloads() {
  const reduced = useReducedMotion() ?? false;
  const { data: workloads, isLoading, isError, refetch, isFetching } = useWorkloads();
  const { data: integration } = useAttestationIntegration();
  const verify = useVerifyAttestation();

  const attestationAvailable = integration?.configured === true;

  // Null while loading or on error, so a failed request never reads as zero.
  const total = workloads ? workloads.length : null;
  // Health is only meaningful once something has actually been attested; the
  // API returns null health for workloads that never were.
  const attested = attestationAvailable && workloads
    ? workloads.filter((w) => w.attestationHealth !== null && w.attestationHealth >= 80).length
    : null;
  const failing = attestationAvailable && workloads
    ? workloads.filter((w) => w.attestationHealth !== null && w.attestationHealth < 50).length
    : null;

  return (
    <motion.div
      variants={pageVariants(reduced)}
      initial="initial"
      animate="animate"
      className="space-y-6"
    >
      <PageHeader
        title="TEE Workloads"
        subtitle="Confidential-computing workloads registered with this platform"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="gap-1.5"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <motion.div
        variants={listVariants(reduced)}
        initial="initial"
        animate="animate"
        className="grid gap-4 sm:grid-cols-3"
      >
        <StatCard
          title="Registered workloads"
          value={total}
          icon={Cpu}
          accent="primary"
          loading={isLoading}
          hint="Workloads added to the inventory"
        />
        <StatCard
          title="Attested"
          value={attested}
          icon={ShieldCheck}
          accent="success"
          loading={isLoading}
          hint={attestationAvailable ? 'Attestation health of 80% or more' : 'Requires an attestation provider'}
        />
        <StatCard
          title="Integrity failures"
          value={failing}
          icon={ShieldAlert}
          accent="danger"
          loading={isLoading}
          hint={attestationAvailable ? 'Attestation health below 50%' : 'Requires an attestation provider'}
        />
      </motion.div>

      <CreatePanel label="Register workload" title="Register a confidential-computing workload">
        {(close) => <WorkloadForm onDone={close} />}
      </CreatePanel>

      {/* Availability is stated once, above the inventory, so nothing below can
          be read as a verification result. */}
      {integration && !integration.configured && (
        <NotConfigured
          title="TEE remote attestation"
          detail={integration.detail}
          requires={integration.requires}
          icon={ShieldQuestion}
        />
      )}

      <SectionCard
        title="Workload inventory"
        description="Hardware-backed enclaves and confidential VMs known to this platform"
        bodyClassName="p-0"
      >
        {isLoading ? (
          <TableSkeleton rows={4} />
        ) : isError ? (
          <EmptyState
            icon={Cpu}
            title="Could not load workloads"
            description="The API did not respond. Check that the server is running, then refresh."
            className="py-12"
          />
        ) : total === 0 ? (
          <EmptyState
            icon={Cpu}
            title="No workloads registered"
            description="Use “Register workload” above to add one. Nothing is pre-populated."
            className="py-12"
          />
        ) : (
          <div className="scroll-x">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Workload</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Attestation</TableHead>
                  <TableHead className="hidden md:table-cell">Measurement</TableHead>
                  <TableHead className="hidden lg:table-cell">Last verified</TableHead>
                  <TableHead className="action-cell">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {workloads?.map((workload) => (
                  <TableRow key={workload.id}>
                    <TableCell>
                      <p className="text-sm font-semibold text-foreground">{workload.name}</p>
                      <p className="text-xs capitalize text-foreground-muted">{workload.type}</p>
                    </TableCell>

                    <TableCell>
                      <Badge variant="secondary" className="text-xs font-semibold">
                        {providerLabel(workload.provider)}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      {/* With no provider connected there is no status to show —
                          not "secured", not "compromised". */}
                      {attestationAvailable && workload.attestationHealth !== null ? (
                        <Badge
                          variant={workload.attestationHealth < 50 ? 'destructive' : 'success'}
                          className="gap-1 text-xs font-semibold"
                        >
                          {workload.attestationHealth < 50 ? (
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          )}
                          {workload.attestationHealth}%
                        </Badge>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-foreground-subtle">
                          <ShieldQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                          Not verified
                        </span>
                      )}
                    </TableCell>

                    <TableCell className="hidden max-w-[16rem] truncate font-mono text-xs text-foreground-muted md:table-cell">
                      <MetricValue value={workload.measurement} />
                    </TableCell>

                    <TableCell className="hidden font-mono text-xs text-foreground-muted lg:table-cell">
                      {workload.lastAttested ? formatRelativeTime(workload.lastAttested) : 'Never'}
                    </TableCell>

                    <TableCell className="action-cell">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => verify.mutate(workload.id)}
                        disabled={verify.isPending}
                        className="h-8 gap-1.5"
                        // The button stays clickable when unconfigured: pressing it
                        // returns the server's real "unavailable" answer, which is
                        // more informative than a disabled control.
                        title={
                          attestationAvailable
                            ? 'Request a fresh attestation quote'
                            : 'Attestation is not connected — this will report why'
                        }
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Verify quote
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>

      {/* The last verification result, reported verbatim. */}
      {verify.data && (
        <div
          className={cn(
            'flex items-start gap-3 rounded-card border px-4 py-3 text-xs',
            verify.data.verified
              ? 'border-success/30 bg-success-soft text-success'
              : 'border-warning/30 bg-warning-soft text-warning'
          )}
          role="status"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">
              {verify.data.verified
                ? 'Quote verified against the manufacturer root of trust'
                : 'Attestation unavailable'}
            </p>
            <p className="leading-relaxed opacity-90">{verify.data.reason}</p>
          </div>
        </div>
      )}
    </motion.div>
  );
}

function WorkloadForm({ onDone }: { onDone: () => void }) {
  const register = useRegisterWorkload();
  const [form, setForm] = useState<WorkloadCreateRequest>({ name: '', type: 'enclave', provider: 'intel-sgx' });
  const [goldenHash, setGoldenHash] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    register.mutate(
      { ...form, ...(goldenHash.trim() ? { goldenHash: goldenHash.trim() } : {}) },
      { onSuccess: onDone }
    );
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field id="wl-name" label="Name" className="sm:col-span-2">
        <input id="wl-name" required maxLength={120} className={fieldClass} value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="payments-enclave" />
      </Field>
      <Field id="wl-type" label="Type">
        <select id="wl-type" className={fieldClass} value={form.type}
          onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as WorkloadCreateRequest['type'] }))}>
          <option value="enclave">Enclave</option>
          <option value="vm">Confidential VM</option>
          <option value="container">Confidential container</option>
        </select>
      </Field>
      <Field id="wl-provider" label="Provider">
        <select id="wl-provider" className={fieldClass} value={form.provider}
          onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value as WorkloadCreateRequest['provider'] }))}>
          <option value="intel-sgx">Intel SGX</option>
          <option value="aws">AWS</option>
          <option value="gcp">GCP</option>
          <option value="azure">Azure</option>
        </select>
      </Field>
      <Field
        id="wl-golden"
        label="Expected measurement (optional)"
        hint="Hex digest, e.g. MRENCLAVE. Leave blank if you do not have it."
        className="sm:col-span-2 lg:col-span-4"
      >
        <input id="wl-golden" pattern="[0-9a-fA-F]{32,128}" className={`${fieldClass} font-mono`}
          value={goldenHash} onChange={(e) => setGoldenHash(e.target.value)} />
      </Field>
      <div className="sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={register.isPending}>
          {register.isPending ? 'Registering…' : 'Register workload'}
        </Button>
      </div>
    </form>
  );
}
