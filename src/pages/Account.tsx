import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldCheck, ShieldOff, Copy, LockKeyhole, Link2, Unlink, LifeBuoy, RefreshCw, Download } from 'lucide-react';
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
import {
  useMfaStatus, useBeginMfaSetup, useConfirmMfa, useChangePassword,
  useDemoStatus, useGoogleLink, useStartGoogleLink, useUnlinkGoogle, useRegenerateRecoveryCodes,
} from '@/hooks/useApi';
import { useCurrentUser } from '@/hooks/useCurrentUser';

/**
 * Account security: TOTP two-factor enrolment.
 *
 * A session's identity trust depends on whether the sign-in included a valid
 * second factor, so this is where a user moves that score off its floor.
 */
export default function Account() {
  const { data: demo, isLoading } = useDemoStatus();
  if (isLoading) return <Skeleton className="h-64" />;
  return demo?.enabled ? <DemoAccount /> : <AccountSettings />;
}

/** The demo has no password to sign in with again, so its account settings are off. */
function DemoAccount() {
  return (
    <div className="space-y-6">
      <PageHeader title="Account security" subtitle="Turned off in the public demo" />
      <SectionCard title="What this page does in a real installation" bodyClassName="space-y-3 text-sm leading-relaxed text-foreground-muted">
        <p>
          You can change your password, turn on two-factor authentication with an authenticator app, save one-time
          recovery codes and link a Google account.
        </p>
        <p>
          The demo signs you in without a password, so changing any of these would only lock you out of your copy.
          To try them, run CloudSentinel on your own computer by following the README.
        </p>
      </SectionCard>
    </div>
  );
}

function AccountSettings() {
  const reduced = useReducedMotion() ?? false;
  const user = useCurrentUser();
  const { data: mfa, isLoading } = useMfaStatus();
  const setup = useBeginMfaSetup();
  const enable = useConfirmMfa('enable');
  const disable = useConfirmMfa('disable');
  const regenerate = useRegenerateRecoveryCodes();
  const [code, setCode] = useState('');
  // Recovery codes just issued; shown until the user says they have saved them.
  const [freshCodes, setFreshCodes] = useState<string[] | null>(null);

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

  // Where a recovery code is also accepted (turning MFA off, new recovery codes).
  const codeOk = isSecondFactorCode(code);
  const secondFactorInput = (id: string) => (
    <Field id={id} label="Code from your authenticator, or a recovery code">
      <input
        id={id}
        autoComplete="one-time-code"
        maxLength={11}
        required
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/[^0-9A-Za-z-]/g, '').toUpperCase())}
        className={cn(fieldClass, 'w-48 font-mono tracking-[0.2em]')}
      />
    </Field>
  );

  return (
    <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="space-y-6">
      <PageHeader title="Account security" subtitle={user ? `Signed in as ${user.username} (${user.role})` : undefined} />

      <PasswordCard username={user?.username} />

      <GoogleCard />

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
        ) : freshCodes ? (
          <RecoveryCodesPanel codes={freshCodes} username={user?.username} onDone={() => setFreshCodes(null)} />
        ) : mfa?.enabled ? (
          <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
            <p className="flex items-start gap-2 text-xs leading-relaxed text-foreground-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              Every sign-in to this account requires a code from your authenticator. Sessions opened that way are
              recorded with MFA verified, and the Zero-Trust engine applies no MFA penalty to their identity score.
            </p>
            <p className={cn(
              'flex items-start gap-2 text-xs leading-relaxed',
              mfa.recoveryCodesRemaining <= 2 ? 'text-danger' : 'text-foreground-muted'
            )}>
              <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {mfa.recoveryCodesRemaining === 0
                ? 'You have no recovery codes. If you lose your phone you will be locked out, so generate a set now.'
                : `${mfa.recoveryCodesRemaining} unused recovery code${mfa.recoveryCodesRemaining === 1 ? '' : 's'} left. Each signs you in once if you lose your phone.`}
            </p>
            {secondFactorInput('mfa-manage-code')}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={regenerate.isPending || !codeOk}
                className="gap-1.5"
                onClick={() => regenerate.mutate(code, {
                  onSuccess: (data) => { setCode(''); setFreshCodes(data.recoveryCodes); },
                })}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {regenerate.isPending ? 'Generating…' : 'Generate new recovery codes'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={disable.isPending || !codeOk}
                className="gap-1.5"
                onClick={() => disable.mutate(code, { onSuccess: () => setCode('') })}
              >
                <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                Turn off two-factor authentication
              </Button>
            </div>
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
                onSuccess: (data) => {
                  setCode('');
                  setup.reset();
                  if (data.recoveryCodes) setFreshCodes(data.recoveryCodes);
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

/** A six-digit authenticator code, or a recovery code like K7QM2-XR4TD. */
function isSecondFactorCode(code: string) {
  return /^(\d{6}|[0-9A-Z]{5}-?[0-9A-Z]{5})$/.test(code);
}

/**
 * Newly issued recovery codes. They exist in plain text only in this response,
 * so the panel stays until the user confirms they have stored them.
 */
function RecoveryCodesPanel({ codes, username, onDone }: { codes: string[]; username?: string; onDone: () => void }) {
  const text = [
    `CloudSentinel recovery codes${username ? ` for ${username}` : ''}`,
    `Generated ${new Date().toISOString().slice(0, 10)}. Each code works once.`,
    '',
    ...codes,
  ].join('\n');

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Recovery codes copied.');
    } catch {
      toast.error('Could not copy. Select the codes and copy them manually.');
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cloudsentinel-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-xs leading-relaxed text-foreground-muted">
        <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        Save these recovery codes somewhere other than your phone, such as a password manager or on paper. If you
        lose your phone, each code signs you in once in place of an authenticator code. They will not be shown again.
      </p>
      <ol className="grid max-w-md grid-cols-2 gap-2 rounded-md border border-border bg-surface-sunken p-4 font-mono text-sm tracking-wider text-foreground">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={copyAll}>
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          Copy all
        </Button>
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={download}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download .txt
        </Button>
        <Button type="button" size="sm" onClick={onDone}>
          I have saved them
        </Button>
      </div>
    </div>
  );
}

/** What the server's redirect back from Google means, keyed by its ?google= value. */
const LINK_RESULTS: Record<string, { ok: boolean; message: string }> = {
  linked: { ok: true, message: 'Google account linked. You can now sign in with Google.' },
  cancelled: { ok: false, message: 'Linking was cancelled at Google.' },
  already_linked: { ok: false, message: 'That Google account is already linked to another CloudSentinel user.' },
  email_unverified: { ok: false, message: 'That Google account has no verified email address.' },
  expired: { ok: false, message: 'The link request expired or your session ended. Try again.' },
  failed: { ok: false, message: 'Google did not complete the link. Try again.' },
};

function GoogleCard() {
  const { data, isLoading } = useGoogleLink();
  const start = useStartGoogleLink();
  const unlink = useUnlinkGoogle();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();

  // Report the outcome of a round trip to Google once, then drop the parameter.
  const result = params.get('google');
  useEffect(() => {
    if (!result) return;
    const outcome = LINK_RESULTS[result] ?? LINK_RESULTS.failed;
    if (outcome.ok) toast.success(outcome.message);
    else toast.error(outcome.message);
    queryClient.invalidateQueries({ queryKey: ['google-link'] });
    setParams((p) => { p.delete('google'); return p; }, { replace: true });
  }, [result, setParams, queryClient]);

  return (
    <SectionCard
      title="Google account"
      description="Sign in with Google instead of your password. Two-factor authentication, if on, is still required."
      actions={
        data && (
          <Badge variant={data.linked ? 'success' : 'secondary'} className="text-xs font-semibold">
            {data.linked ? 'Linked' : 'Not linked'}
          </Badge>
        )
      }
      bodyClassName="space-y-4"
    >
      {isLoading ? (
        <Skeleton className="h-16" />
      ) : !data?.configured && !data?.linked ? (
        <p className="text-xs leading-relaxed text-foreground-muted">
          Sign in with Google is not configured on this server. Set <code className="font-mono">GOOGLE_CLIENT_ID</code> and{' '}
          <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in <code className="font-mono">.env</code> and restart the API.
        </p>
      ) : data?.linked ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs leading-relaxed text-foreground-muted">
            Linked to <span className="font-medium text-foreground">{data.email ?? 'a Google account'}</span>.
          </p>
          <Button variant="outline" size="sm" onClick={() => unlink.mutate()} disabled={unlink.isPending} className="gap-1.5">
            <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
            {unlink.isPending ? 'Unlinking…' : 'Unlink'}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-foreground-muted">
            You will be sent to Google to choose an account. Only the account you link here can sign in to{' '}
            this CloudSentinel user; Google never creates new users.
          </p>
          <Button onClick={() => start.mutate()} disabled={start.isPending} className="gap-1.5">
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            {start.isPending ? 'Opening Google…' : 'Link Google account'}
          </Button>
        </div>
      )}
    </SectionCard>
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
