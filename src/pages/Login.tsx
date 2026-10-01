import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Eye, EyeOff, Loader2 } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { pageVariants } from '@/lib/motion';
import { BASE_URL } from '@/lib/api-client';

export default function Login() {
  const reduced = useReducedMotion() ?? false;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // Set once the server says this account needs a TOTP code.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      toast.error('Enter both a username and a password.');
      return;
    }

    setLoading(true);
    try {
      // credentials: 'include' lets the browser store the refresh-token cookie.
      const response = await fetch(`${BASE_URL}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password, ...(needsCode ? { code } : {}) }),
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
  };

  const fieldClass = cn(
    'w-full rounded-md border border-border bg-surface-sunken px-3 py-2.5 text-sm text-foreground',
    'placeholder:text-foreground-subtle transition-colors duration-fast',
    'focus-visible:border-primary focus-visible:outline-none',
    'disabled:cursor-not-allowed disabled:opacity-60'
  );

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4">
      <div className="absolute inset-0 bg-dot-grid opacity-60" aria-hidden="true" />
      <div
        className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-primary/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="absolute -bottom-40 -right-40 h-96 w-96 rounded-full bg-accent/10 blur-3xl"
        aria-hidden="true"
      />

      <motion.div
        variants={pageVariants(reduced)}
        initial="initial"
        animate="animate"
        className="relative z-10 w-full max-w-md"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-card bg-primary shadow-raised">
            <Shield className="h-6 w-6 text-primary-foreground" aria-hidden="true" />
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">CloudSentinel</h1>
          <p className="mt-2 text-sm text-foreground-muted">
            Zero-Trust, confidential computing, and post-quantum cryptography
          </p>
        </div>

        <div className="surface-card p-7 shadow-raised">
          <form onSubmit={handleLogin} className="space-y-5">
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

            {needsCode && (
              <div className="space-y-1.5">
                <label htmlFor="login-code" className="metric-label block">Authenticator code</label>
                <input
                  id="login-code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  className={cn(fieldClass, 'font-mono tracking-[0.4em]')}
                  disabled={loading}
                />
              </div>
            )}

            <Button type="submit" className="w-full gap-2" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-6 border-t border-border pt-4 text-center text-[11px] leading-relaxed text-foreground-subtle">
            The initial account is created from <code className="font-mono">ADMIN_PASSWORD</code> on
            first run. All actions are recorded in the audit trail.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
