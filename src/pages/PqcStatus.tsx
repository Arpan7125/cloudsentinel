import { useState } from 'react';
import { KeyRound, RefreshCw, BookOpen, Play, CheckCircle2, XCircle } from 'lucide-react';
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  usePqcAlgorithms, usePqcInventory, useRunPqcHandshake, useRegisterPqcService, useUpdatePqcService,
} from '@/hooks/useApi';
import { CreatePanel, Field } from '@/components/shared/FormControls';
import { fieldClass } from '@/lib/formStyles';
import type { PQCService, PqcServiceCreateRequest } from '@/types/api';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/shared/EmptyState';
import { TableSkeleton, Skeleton } from '@/components/shared/Skeleton';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { pageVariants, transcriptLineVariants, listVariants } from '@/lib/motion';

/**
 * Post-quantum cryptography.
 *
 * The console runs real ML-KEM-768 and ML-DSA-65 operations server-side via
 * @noble/post-quantum and prints the measured key sizes, ciphertext sizes,
 * signature sizes and timings that came back, including a negative control that
 * must reject a tampered message.
 *
 * It replaces a scripted panel that printed fixed lines on setTimeout delays —
 * "[OQS-KEM] Decapsulation signature match. Handshake complete!" — while no
 * cryptography ran and no PQC library was installed.
 */
export default function PqcStatus() {
  const reduced = useReducedMotion() ?? false;
  const { data: algorithms, isLoading: algorithmsLoading, refetch, isFetching } = usePqcAlgorithms();
  const { data: inventory, isLoading: inventoryLoading } = usePqcInventory();
  const handshake = useRunPqcHandshake();

  const [message, setMessage] = useState('CloudSentinel attestation payload');

  const result = handshake.data;

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader
        title="Post-Quantum Cryptography"
        subtitle="NIST-standardised primitives executed in-process, with measured sizes and timings"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5">
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {/* Algorithms this build can actually execute. */}
      <SectionCard
        title="Available algorithms"
        description="Implemented by @noble/post-quantum and executable by this deployment"
        bodyClassName="p-0"
      >
        {algorithmsLoading ? (
          <TableSkeleton rows={2} />
        ) : (
          <div className="scroll-x">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Algorithm</TableHead>
                  <TableHead>NIST standard</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Security category</TableHead>
                  <TableHead className="hidden md:table-cell">Implementation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {algorithms?.map((algo) => (
                  <TableRow key={algo.id}>
                    <TableCell className="text-sm font-semibold text-foreground">{algo.name}</TableCell>
                    <TableCell>
                      <Badge variant="success" className="text-[10px] font-semibold">{algo.standard}</Badge>
                    </TableCell>
                    <TableCell className="text-xs capitalize text-foreground-muted">
                      {algo.type === 'kem' ? 'Key encapsulation' : 'Digital signature'}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-foreground-muted">
                      Category {algo.securityCategory}
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-foreground-muted md:table-cell">
                      {algo.library}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Live execution console. */}
        <SectionCard
          className="xl:col-span-2"
          title="Cryptographic operations"
          description="Runs a real key encapsulation and a real sign/verify, and reports what was measured"
          bodyClassName="space-y-4"
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="pqc-message">Message to sign</label>
            <input
              id="pqc-message"
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Message to sign"
              className={cn(
                'min-w-0 flex-1 rounded-md border border-border bg-surface-sunken px-3 py-2',
                'font-mono text-xs text-foreground placeholder:text-foreground-subtle',
                'focus-visible:border-primary focus-visible:outline-none'
              )}
            />
            <Button
              onClick={() => handshake.mutate(message || undefined)}
              disabled={handshake.isPending}
              className="gap-1.5"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {handshake.isPending ? 'Running…' : 'Run ML-KEM + ML-DSA'}
            </Button>
          </div>

          <div
            className="surface-console h-64 overflow-y-auto p-4"
            role="log"
            aria-live="polite"
            aria-label="Cryptographic operation transcript"
          >
            {!result && !handshake.isPending && (
              <p className="flex h-full items-center justify-center text-center text-xs text-canvas/60">
                No operations run yet. Press “Run ML-KEM + ML-DSA” to execute the primitives.
              </p>
            )}

            {handshake.isPending && (
              <p className="text-xs text-canvas/60">Executing key encapsulation and signature…</p>
            )}

            <AnimatePresence>
              {result?.transcript.map((line, idx) => (
                <motion.p
                  key={`${result.executedAt}-${idx}`}
                  variants={transcriptLineVariants(reduced)}
                  initial="initial"
                  animate="animate"
                  transition={{ delay: reduced ? 0 : idx * 0.05 }}
                  className={cn(
                    'text-[11px] leading-relaxed',
                    line.level === 'success' && 'font-semibold text-success',
                    line.level === 'error' && 'font-semibold text-danger',
                    line.level === 'info' && 'text-canvas/80'
                  )}
                >
                  {line.text}
                </motion.p>
              ))}
            </AnimatePresence>
          </div>

          {result && (
            <motion.div
              variants={listVariants(reduced)}
              initial="initial"
              animate="animate"
              className="grid gap-3 sm:grid-cols-2"
            >
              <MeasurementPanel
                title="ML-KEM-768 key encapsulation"
                ok={result.kem.secretsMatch}
                okLabel="Shared secrets agree"
                failLabel="Shared secrets differ"
                rows={[
                  ['Public key', `${result.kem.sizesBytes.publicKey} B`],
                  ['Ciphertext', `${result.kem.sizesBytes.cipherText} B`],
                  ['Shared secret', `${result.kem.sizesBytes.sharedSecret} B`],
                  ['Total time', `${result.kem.timingsMs.total} ms`],
                ]}
              />
              <MeasurementPanel
                title="ML-DSA-65 signature"
                ok={result.signature.signatureValid && result.signature.tamperedRejected}
                okLabel="Verified, tampered message rejected"
                failLabel="Verification failed"
                rows={[
                  ['Public key', `${result.signature.sizesBytes.publicKey} B`],
                  ['Signature', `${result.signature.sizesBytes.signature} B`],
                  ['Sign time', `${result.signature.timingsMs.sign} ms`],
                  ['Verify time', `${result.signature.timingsMs.verify} ms`],
                ]}
              />
            </motion.div>
          )}
        </SectionCard>

        <SectionCard
          title="NIST control mapping"
          description="Reference material, not an assessment of this deployment"
          bodyClassName="space-y-3"
        >
          <div className="flex items-center gap-2 text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-semibold">SP 800-53 SC-13</span>
          </div>
          <div className="space-y-3">
            <ReferenceNote
              title="SC-13 Cryptographic protection"
              body="Requires cryptographic mechanisms appropriate to the sensitivity of the information being protected."
            />
            <ReferenceNote
              title="FIPS 203 — ML-KEM"
              body="Module-lattice key encapsulation. ML-KEM-768 targets security category 3 with a 1,184-byte public key and a 1,088-byte ciphertext — the sizes reported by the console above."
            />
            <ReferenceNote
              title="FIPS 204 — ML-DSA"
              body="Module-lattice digital signatures. ML-DSA-65 targets security category 3 with a 1,952-byte public key and roughly 3.3 KB signatures."
            />
          </div>
        </SectionCard>
      </div>

      <CreatePanel label="Add service" title="Track a service's post-quantum migration">
        {(close) => <PqcServiceForm onDone={close} />}
      </CreatePanel>

      {/* Operator-registered migration tracking. Empty unless they add entries. */}
      <SectionCard
        title="Migration inventory"
        description="Services you have registered for tracking. This list is not pre-populated."
        bodyClassName="p-0"
      >
        {inventoryLoading ? (
          <Skeleton className="m-4 h-24" />
        ) : !inventory || inventory.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            title="No services registered for migration tracking"
            description="Use “Add service” above to record a service's target algorithm and progress."
            className="py-12"
          />
        ) : (
          <div className="scroll-x">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Service</TableHead>
                  <TableHead>Target algorithm</TableHead>
                  <TableHead>Deployment status</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead className="text-right">Update</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventory.map((svc) => (
                  <PqcInventoryRow key={`${svc.id}-${svc.migrationProgress}-${svc.deploymentStatus}`} svc={svc} />
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>
    </motion.div>
  );
}

function MeasurementPanel({
  title,
  ok,
  okLabel,
  failLabel,
  rows,
}: {
  title: string;
  ok: boolean;
  okLabel: string;
  failLabel: string;
  rows: Array<[string, string]>;
}) {
  return (
    <div className="rounded-card border border-border bg-surface-sunken p-4">
      <p className="text-xs font-semibold text-foreground">{title}</p>

      <p className={cn('mt-1.5 flex items-center gap-1.5 text-[11px] font-medium', ok ? 'text-success' : 'text-danger')}>
        {ok ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
        {ok ? okLabel : failLabel}
      </p>

      <dl className="mt-3 space-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 text-[11px]">
            <dt className="text-foreground-muted">{label}</dt>
            <dd className="font-mono tabular-nums text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ReferenceNote({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-md border border-border bg-surface-sunken p-3">
      <h4 className="text-[11px] font-semibold uppercase tracking-wide text-foreground">{title}</h4>
      <p className="mt-1.5 text-[11px] leading-relaxed text-foreground-muted">{body}</p>
    </div>
  );
}

const DEPLOYMENT_STATUSES: PQCService['deploymentStatus'][] = ['planned', 'testing', 'deployed', 'deprecated'];

/** One inventory row, with the operator's reported progress editable in place. */
function PqcInventoryRow({ svc }: { svc: PQCService }) {
  const update = useUpdatePqcService();
  const [progress, setProgress] = useState(String(svc.migrationProgress));
  const [status, setStatus] = useState(svc.deploymentStatus);
  const value = Number(progress);
  const valid = progress !== '' && value >= 0 && value <= 100;
  const changed = value !== svc.migrationProgress || status !== svc.deploymentStatus;

  return (
    <TableRow>
      <TableCell className="text-sm font-semibold text-foreground">{svc.name}</TableCell>
      <TableCell className="font-mono text-xs text-foreground-muted">{svc.shortName}</TableCell>
      <TableCell>
        <label className="sr-only" htmlFor={`status-${svc.id}`}>Deployment status for {svc.name}</label>
        <select id={`status-${svc.id}`} className={cn(fieldClass, 'w-28 capitalize')} value={status}
          onChange={(e) => setStatus(e.target.value as PQCService['deploymentStatus'])}>
          {DEPLOYMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-sunken">
            <div className="h-full rounded-full bg-primary" style={{ width: `${svc.migrationProgress}%` }} />
          </div>
          <label className="sr-only" htmlFor={`progress-${svc.id}`}>Progress for {svc.name}</label>
          <input id={`progress-${svc.id}`} type="number" min={0} max={100}
            className={cn(fieldClass, 'w-16 font-mono')} value={progress}
            onChange={(e) => setProgress(e.target.value)} />
          <span className="text-xs text-foreground-muted">%</span>
        </div>
      </TableCell>
      <TableCell className="text-right">
        <Button
          variant="outline"
          size="sm"
          disabled={!changed || !valid || update.isPending}
          onClick={() => update.mutate({ id: svc.id, migrationProgress: value, deploymentStatus: status })}
        >
          Save
        </Button>
      </TableCell>
    </TableRow>
  );
}

function PqcServiceForm({ onDone }: { onDone: () => void }) {
  const register = useRegisterPqcService();
  const [form, setForm] = useState<PqcServiceCreateRequest>({
    name: '',
    shortName: 'ML-KEM-768',
    type: 'kem',
    nistStatus: 'standardized',
    deploymentStatus: 'planned',
    migrationProgress: 0,
    keySize: '',
    securityLevel: 3,
  });
  const set = <K extends keyof PqcServiceCreateRequest>(key: K, value: PqcServiceCreateRequest[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    register.mutate(form, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field id="pqc-name" label="Service" className="sm:col-span-2">
        <input id="pqc-name" required maxLength={120} className={fieldClass} value={form.name}
          onChange={(e) => set('name', e.target.value)} placeholder="Customer API TLS" />
      </Field>
      <Field id="pqc-algo" label="Target algorithm">
        <input id="pqc-algo" required maxLength={60} className={fieldClass} value={form.shortName}
          onChange={(e) => set('shortName', e.target.value)} />
      </Field>
      <Field id="pqc-type" label="Type">
        <select id="pqc-type" className={fieldClass} value={form.type}
          onChange={(e) => set('type', e.target.value as PqcServiceCreateRequest['type'])}>
          <option value="kem">Key encapsulation</option>
          <option value="signature">Digital signature</option>
          <option value="hash">Hash-based</option>
        </select>
      </Field>
      <Field id="pqc-nist" label="NIST status">
        <select id="pqc-nist" className={fieldClass} value={form.nistStatus}
          onChange={(e) => set('nistStatus', e.target.value as PqcServiceCreateRequest['nistStatus'])}>
          <option value="standardized">Standardized</option>
          <option value="selected">Selected</option>
          <option value="candidate">Candidate</option>
          <option value="alternate">Alternate</option>
        </select>
      </Field>
      <Field id="pqc-key" label="Key size">
        <input id="pqc-key" required maxLength={60} className={fieldClass} value={form.keySize}
          onChange={(e) => set('keySize', e.target.value)} placeholder="1184 B" />
      </Field>
      <Field id="pqc-level" label="Security category">
        <select id="pqc-level" className={fieldClass} value={form.securityLevel}
          onChange={(e) => set('securityLevel', Number(e.target.value))}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Category {n}</option>)}
        </select>
      </Field>
      <Field id="pqc-progress" label="Progress (%)">
        <input id="pqc-progress" type="number" min={0} max={100} required className={fieldClass}
          value={form.migrationProgress} onChange={(e) => set('migrationProgress', Number(e.target.value))} />
      </Field>
      <div className="sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={register.isPending}>
          {register.isPending ? 'Adding…' : 'Add service'}
        </Button>
      </div>
    </form>
  );
}
