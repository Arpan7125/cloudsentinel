import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { KeyRound, ShieldCheck, ShieldOff, Copy, LockKeyhole } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PageHeader, SectionCard } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/shared/Skeleton';
import { Field } from '@/components/shared/FormControls';
import { fieldClass } from '@/lib/formStyles';
import { cn } from '@/lib/utils';
import { pageVariants } from '@/lib/motion';
import { useMfaStatus, useBeginMfaSetup, useConfirmMfa, useChangePassword } from '@/hooks/useApi';
import { useCurrentUser } from '@/hooks/useCurrentUser';

/**
 * Account security: TOTP two-factor enrolment.
 *
 * A session's identity trust depends on whether the sign-in included a valid
 * second factor, so this is where a user moves that score off its floor.
 */
export default function Account() {
  const reduced = useReducedMotion() ?? false;
  const user = useCurrentUser();
  const { data: mfa, isLoading } = useMfaStatus();
  const setup = useBeginMfaSetup();
  const enable = useConfirmMfa('enable');
  const disable = useConfirmMfa('disable');
  const [code, setCode] = useState('');

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied.`);
    } catch {
      toast.error('Could not copy — select the text and copy it manually.');
    }
  };

  const codeInput = (id: string) => (
    <Field id={id} label="6-digit code from your authenticator">
      <input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        className={cn(fieldClass, 'w-40 font-mono tracking-[0.3em]')}
      />
    </Field>
  );

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader title="Account security" subtitle={user ? `Signed in as ${user.username} (${user.role})` : undefined} />

      <PasswordCard username={user?.username} />

      <SectionCard
        title="Two-factor authentication"
        description="Time-based one-time codes (RFC 6238), compatible with Google Authenticator, Microsoft Authenticator, Authy and 1Password"
        actions={
          mfa && (
            <Badge variant={mfa.enabled ? 'success' : 'secondary'} className="text-xs font-semibold">
              {mfa.enabled ? 'On' : 'Off'}
            </Badge>
          )
        }
        bodyClassName="space-y-4"
      >
        {isLoading ? (
          <Skeleton className="h-24" />
        ) : mfa?.enabled ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              disable.mutate(code, { onSuccess: () => setCode('') });
            }}
          >
            <p className="flex items-start gap-2 text-xs leading-relaxed text-foreground-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              Every sign-in to this account requires a code from your authenticator. Sessions opened that way are
              recorded with MFA verified, and the Zero-Trust engine applies no MFA penalty to their identity score.
            </p>
            {codeInput('mfa-disable-code')}
            <Button type="submit" variant="outline" disabled={disable.isPending || code.length !== 6} className="gap-1.5">
              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
              Turn off two-factor authentication
            </Button>
          </form>
        ) : !setup.data ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-foreground-muted">
              Without a second factor, sessions from this account are recorded with no MFA, and the Zero-Trust
              engine deducts 80 points from their identity score.
            </p>
            <Button onClick={() => setup.mutate()} disabled={setup.isPending} className="gap-1.5">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {setup.isPending ? 'Generating…' : 'Set up two-factor authentication'}
            </Button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              enable.mutate(code, {
                onSuccess: () => {
                  setCode('');
                  setup.reset();
                },
              });
            }}
          >
            <ol className="list-decimal space-y-3 pl-4 text-xs leading-relaxed text-foreground-muted">
              <li>
                Scan this code with your authenticator app:
                <SetupQr uri={setup.data.otpauthUri} />
                Or add an account manually and choose to enter a setup key. Use account name
                “CloudSentinel:{user?.username}”, this key, and the time-based option:
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="break-all rounded-md border border-border bg-surface-sunken px-3 py-2 font-mono text-sm tracking-wider text-foreground">
                    {setup.data.secret.match(/.{1,4}/g)?.join(' ')}
                  </code>
                  <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={() => copy(setup.data!.secret, 'Key')}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy key
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={() => copy(setup.data!.otpauthUri, 'Setup link')}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy otpauth:// link
                  </Button>
                </div>
              </li>
              <li>Enter the 6-digit code the app shows to confirm it is working. Two-factor turns on only after this.</li>
            </ol>
            {codeInput('mfa-enable-code')}
            <div className="flex gap-2">
              <Button type="submit" disabled={enable.isPending || code.length !== 6}>
                {enable.isPending ? 'Checking…' : 'Confirm and turn on'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => { setup.reset(); setCode(''); }}>
                Cancel
              </Button>
            </div>
            <p className="text-xs text-foreground-subtle">
              This key is shown once. It is stored encrypted on the server and never displayed again.
            </p>
          </form>
        )}
      </SectionCard>
    </motion.div>
  );
}

function PasswordCard({ username }: { username?: string }) {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');

  const problem =
    next.length > 0 && next.length < 12 ? 'Use at least 12 characters.'
    : username && next.toLowerCase().includes(username.toLowerCase()) ? 'Do not include your username.'
    : next && next === current ? 'Choose a password different from the current one.'
    : confirm && confirm !== next ? 'The two new passwords do not match.'
    : null;

  return (
    <SectionCard
      title="Password"
      description="Changing it signs out every other session of this account"
      bodyClassName="space-y-4"
    >
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate(
            { currentPassword: current, newPassword: next },
            { onSuccess: () => { setCurrent(''); setNext(''); setConfirm(''); } }
          );
        }}
      >
        {/* Hidden username field lets password managers file the new password correctly. */}
        <input type="text" name="username" autoComplete="username" value={username ?? ''} readOnly hidden />
        <Field id="pw-current" label="Current password">
          <input id="pw-current" type="password" autoComplete="current-password" required
            className={fieldClass} value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field id="pw-new" label="New password" hint="At least 12 characters">
          <input id="pw-new" type="password" autoComplete="new-password" required minLength={12} maxLength={128}
            className={fieldClass} value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field id="pw-confirm" label="Confirm new password">
          <input id="pw-confirm" type="password" autoComplete="new-password" required
            className={fieldClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <Button
            type="submit"
            disabled={change.isPending || !current || !next || next !== confirm || problem !== null}
            className="gap-1.5"
          >
            <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
            {change.isPending ? 'Changing…' : 'Change password'}
          </Button>
          {problem && <p className="text-xs text-danger" role="alert">{problem}</p>}
        </div>
      </form>
    </SectionCard>
  );
}

/**
 * The otpauth:// enrolment link as a QR code. Rendered in the browser, so the
 * secret it carries is never sent to a third-party QR service.
 */
function SetupQr({ uri }: { uri: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(uri, { margin: 1, width: 192, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setSrc(url); })
      .catch(() => { if (!cancelled) setSrc(null); });
    return () => { cancelled = true; };
  }, [uri]);
  if (!src) return null;
  return (
    <img
      src={src}
      width={192}
      height={192}
      alt="QR code for adding CloudSentinel to an authenticator app"
      className="my-3 rounded-md border border-border bg-white p-1"
    />
  );
}
