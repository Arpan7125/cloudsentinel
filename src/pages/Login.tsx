import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { BalanceMark } from '@/components/shared/BalanceMark';
import { SignInScale } from '@/components/shared/SignInScale';
import { pageVariants } from '@/lib/motion';
import { sessionEnded, clearSessionEnded } from '@/lib/session';
import { BASE_URL } from '@/lib/api-client';
import { useDemoStatus } from '@/hooks/useApi';

/** Messages for the server's redirect back from Google, keyed by its ?google= value. */
const GOOGLE_ERRORS: Record<string, string> = {
  not_linked: 'That Google account is not linked to a CloudSentinel user. Sign in with your password, then link it from Account security.',
  cancelled: 'Google sign-in was cancelled.',
  email_unverified: 'That Google account has no verified email address.',
  expired: 'The Google sign-in took too long. Try again.',
  failed: 'Google sign-in did not complete. Try again.',
};

export default function Login() {
  const reduced = useReducedMotion() ?? false;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // Set once the server says this account needs a TOTP code.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [ended] = useState(sessionEnded);
  const navigate = useNavigate();
  const { data: demo, isLoading: checkingDemo } = useDemoStatus();
  const [params, setParams] = useSearchParams();
  // Whether the server offers "Sign in with Google".
  const [googleConfigured, setGoogleConfigured] = useState(false);
  // Set after Google has verified the user and the server is waiting for the
  // sign-in to be completed (with a TOTP code, if the account has one).
  const [googlePending, setGooglePending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE_URL}/api/v1/auth/google/config`)
      .then((r) => r.json())
      .then((env) => { if (!cancelled) setGoogleConfigured(Boolean(env.data?.configured)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  /**
   * Posts a sign-in request and handles the outcomes shared by the password
   * and Google paths: a TOTP prompt, an error, or the token to store.
   */
  const submit = useCallback(async (path: string, body: Record<string, string>) => {
    setLoading(true);
    clearSessionEnded();
    try {
      // credentials: 'include' lets the browser store the refresh-token cookie.
      const response = await fetch(`${BASE_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });

      const envelope = await response.json();
      if (envelope.error?.code === 'ERR_MFA_REQUIRED') {
        setNeedsCode(true);
        toast.info('Enter the 6-digit code from your authenticator app.');
        return;
      }
      if (envelope.error?.code === 'ERR_MFA_INVALID') setCode('');
      if (!response.ok || envelope.success === false) {
        throw new Error(envelope.error?.message ?? 'Invalid username or password');
      }

      // The API wraps every response in { success, data, meta }. This read was
      // previously `data.accessToken`, which is not a field the server sends —
      // login stored the string "undefined" and every subsequent request 401'd.
      const token = envelope.data?.token;
      if (!token) {
        throw new Error('Login succeeded but no token was returned.');
      }

      localStorage.setItem('cs-token', token);
      if (envelope.data.user) {
        localStorage.setItem('cs-user', JSON.stringify(envelope.data.user));
      }

      toast.success('Signed in.');
      navigate('/overview');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  // The server redirects back here from Google with ?google=<result>.
  const googleResult = params.get('google');
  useEffect(() => { document.title = 'CloudSentinel'; }, []);
  // React's development double-run of effects must not complete the sign-in twice.
  const handledGoogle = useRef(false);
  useEffect(() => {
    if (!googleResult || handledGoogle.current) return;
    handledGoogle.current = true;
    setParams((p) => { p.delete('google'); return p; }, { replace: true });
    if (googleResult === 'continue') {
      setGooglePending(true);
      submit('/api/v1/auth/google/complete', {});
      return;
    }
    toast.error(GOOGLE_ERRORS[googleResult] ?? GOOGLE_ERRORS.failed);
  }, [googleResult, setParams, submit]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (googlePending) {
      await submit('/api/v1/auth/google/complete', { code });
      return;
    }
    if (!username.trim() || !password.trim()) {
      toast.error('Enter both a username and a password.');
      return;
    }
    await submit('/api/v1/auth/login', { username, password, ...(needsCode ? { code } : {}) });
  };

  const startGoogle = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${BASE_URL}/api/v1/auth/google/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ mode: 'login' }),
      });
      const envelope = await response.json();
      if (!response.ok || !envelope.data?.url) {
        throw new Error(envelope.error?.message ?? 'Could not start Google sign-in.');
      }
      window.location.assign(envelope.data.url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start Google sign-in.');
      setLoading(false);
    }
  };

  const fieldClass = cn(
    'w-full rounded-md border border-border bg-surface-sunken px-3 py-2.5 text-sm text-foreground',
    'placeholder:text-foreground-subtle transition-colors duration-fast',
    'focus-visible:border-primary focus-visible:outline-none',
    'disabled:cursor-not-allowed disabled:opacity-60'
  );

  return (
    <div className="bg-canvas">
      <div className="bg-sky text-sky-ink">
        <header className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-5 sm:px-8">
          <p className="flex items-center gap-2 font-semibold sm:gap-3 sm:text-lg">
            <BalanceMark className="h-7 w-7" />
            CloudSentinel
          </p>
          <a className="inline-flex h-11 items-center font-medium underline underline-offset-4" href="https://github.com/Arpan7125/cloudsentinel">
            Read the code
          </a>
        </header>

        <main className="mx-auto grid max-w-[1360px] gap-x-16 gap-y-10 px-5 pb-14 pt-6 sm:px-8 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:pb-12 lg:pt-0">
          <motion.div variants={pageVariants(reduced)} initial="initial" animate="animate" className="min-w-0">
            <h1 className="text-balance text-[clamp(2.5rem,5.4vw,4.75rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-sky-ink">
              Every <span className="whitespace-nowrap">sign-in</span> goes on the scale
            </h1>
            <p className="mt-5 max-w-[44ch] text-lg leading-relaxed text-sky-muted">
              CloudSentinel scores each session on the person, the device, the behaviour and the network, and weighs it
              again every 30 seconds. Change the sign-in and watch the balance move.
            </p>

            <div className="mt-8">
              {ended && !checkingDemo && (
                <p role="status" className="mb-4 max-w-md rounded-card bg-surface px-4 py-3 text-sm font-medium text-foreground">
                  {demo?.enabled ? 'Your demo copy has ended. Start a new one below.' : 'Your session has ended. Sign in again.'}
                </p>
              )}

              {checkingDemo ? (
                <p className="text-base" role="status">Connecting to the server…</p>
              ) : demo?.enabled ? (
                <>
                  <button type="button" className="start-button" disabled={loading} onClick={() => submit('/api/v1/demo/start', {})}>
                    {loading && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                    {loading ? 'Preparing your copy…' : 'Start the demo'}
                  </button>
                  <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-sky-muted">
                    No account needed. You get your own private copy, filled with sample data. It is deleted
                    after {demo.idleMinutes ?? 30} minutes without use, or after 2 hours.
                  </p>
                </>
              ) : (
                <div className="surface-card max-w-md p-6">
                  <form onSubmit={handleLogin} className="space-y-5">
                    {googlePending ? (
                      <p className="text-sm text-foreground-muted">
                        {needsCode
                          ? 'Google verified your account. Enter your authenticator code to finish signing in.'
                          : 'Google verified your account. Finishing sign-in…'}
                      </p>
                    ) : (<>
                    <div className="space-y-1.5">
                      <label htmlFor="login-username" className="metric-label block">Username</label>
                      <input
                        id="login-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className={fieldClass}
                        placeholder="admin"
                        disabled={loading}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="login-password" className="metric-label block">Password</label>
                      <div className="relative">
                        <input
                          id="login-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className={cn(fieldClass, 'pr-10')}
                          disabled={loading}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          aria-pressed={showPassword}
                          className="absolute inset-y-0 right-0 flex items-center rounded-md px-3 text-foreground-subtle hover:text-foreground"
                        >
                          {showPassword
                            ? <EyeOff className="h-4 w-4" aria-hidden="true" />
                            : <Eye className="h-4 w-4" aria-hidden="true" />}
                        </button>
                      </div>
                    </div>
                    </>)}

                    {needsCode && (
                      <div className="space-y-1.5">
                        <label htmlFor="login-code" className="metric-label block">Authenticator code</label>
                        <input
                          id="login-code"
                          name="code"
                          autoComplete="one-time-code"
                          maxLength={11}
                          required
                          autoFocus
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/[^0-9A-Za-z-]/g, '').toUpperCase())}
                          className={cn(fieldClass, 'font-mono tracking-[0.3em]')}
                          disabled={loading}
                        />
                        <p className="text-xs text-foreground-subtle">
                          Lost your phone? Enter one of your recovery codes instead.
                        </p>
                      </div>
                    )}

                    <Button type="submit" className="w-full gap-2" disabled={loading}>
                      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      {loading ? 'Signing in…' : 'Sign in'}
                    </Button>
                  </form>

                  {googleConfigured && !googlePending && (
                    <>
                      <div className="my-5 flex items-center gap-3 text-xs text-foreground-subtle" aria-hidden="true">
                        <span className="h-px flex-1 bg-border" />
                        or
                        <span className="h-px flex-1 bg-border" />
                      </div>
                      <Button type="button" variant="outline" className="w-full gap-2" onClick={startGoogle} disabled={loading}>
                        <GoogleMark />
                        Sign in with Google
                      </Button>
                    </>
                  )}

                  <p className="mt-6 border-t border-border pt-4 text-center text-xs leading-relaxed text-foreground-subtle">
                    The initial account is created from <code className="font-mono">ADMIN_PASSWORD</code> on
                    first run. All actions are recorded in the audit trail.
                  </p>
                </div>
              )}
            </div>
          </motion.div>

          <section aria-label="Weigh a sign-in" className="min-w-0">
            <SignInScale />
          </section>
        </main>
      </div>

      <WhatItDoes demo={Boolean(demo?.enabled)} />
    </div>
  );
}

/** What the program really does and does not do. The README's table is the longer version. */
function WhatItDoes({ demo }: { demo: boolean }) {
  return (
    <section className="mx-auto max-w-[1360px] px-5 py-16 sm:px-8 sm:py-24">
      <h2 className="max-w-[18ch] text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
        What is real, and what is not
      </h2>
      <div className="mt-10 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
        <dl className="divide-y divide-border border-y border-border">
          {[
            ['Findings from AWS and Google Cloud', demo
              ? 'Send yourself a sample GuardDuty or Security Command Center finding. It goes through the same parser as a real one and appears in the incident log while you watch, and on the map if it carries a location.'
              : 'GuardDuty and Security Command Center findings are parsed as they arrive, and placed on a map where the source gave a location.'],
            ['Trust scores', 'Worked out from what each session recorded, by the formula on the scale above. Ending a session stops its access at once.'],
            ['Post-quantum cryptography', 'ML-KEM-768 and ML-DSA-65 run for real on the server, including a tampered message that has to fail.'],
            ['Anomaly detection', 'Written rules with fixed weights. It is not a trained model and does not claim to be.'],
          ].map(([name, text]) => (
            <div key={name} className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <dt className="text-lg font-medium leading-snug">{name}</dt>
              <dd className="leading-relaxed text-foreground-muted">{text}</dd>
            </div>
          ))}
        </dl>
        <div>
          <h3 className="text-lg font-medium">What it does not do</h3>
          <ul className="mt-3 list-disc space-y-3 pl-5 leading-relaxed text-foreground-muted">
            <li>It blocks nothing. Policies are recorded and can be tried out, but CloudSentinel does not stand in front of a network.</li>
            <li>It cannot check secure hardware. Those pages say so instead of showing a result.</li>
            <li>It is a student portfolio project, not a product to protect a company with.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/** The Google "G", as Google's sign-in branding guidelines ask for on this button. */
function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
