import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Menu, Wifi, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAppStore } from '@/store/useAppStore';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAlertRecipient, useDemoStatus, useSaveAlertRecipient } from '@/hooks/useApi';
import { BASE_URL } from '@/lib/api-client';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { queryClient } from '@/lib/queryClient';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const routeLabels: Record<string, { title: string; description: string }> = {
  '/overview': { title: 'Overview', description: 'Security posture at a glance' },
  '/threats': { title: 'Threats', description: 'Ingested threat intelligence' },
  '/zta-policies': { title: 'ZTA Policies', description: 'Zero-Trust access policies' },
  '/attestation': { title: 'Attestation', description: 'Hardware integrity verification' },
  '/sessions': { title: 'Sessions', description: 'Identity-aware access monitoring' },
  '/workloads': { title: 'TEE Workloads', description: 'Confidential-computing workloads' },
  '/pqc-status': { title: 'PQC Status', description: 'Post-quantum cryptography' },
  '/compliance': { title: 'Compliance', description: 'Control assessments' },
  '/predictions': { title: 'Anomaly Detection', description: 'Heuristic scoring' },
  '/audit-log': { title: 'Audit Log', description: 'Recorded activity trail' },
  '/account': { title: 'Account', description: 'Sign-in security' },
};

const wsTone = {
  connected: { dot: 'bg-success', label: 'Connected' },
  reconnecting: { dot: 'bg-warning', label: 'Reconnecting' },
  disconnected: { dot: 'bg-danger', label: 'Disconnected' },
} as const;

export function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  // The hamburger is mobile-only, so it drives the drawer, not the rail width.
  const { toggleMobileNav } = useAppStore();
  const { wsStatus, connect, disconnect } = useWebSocket();

  // Identity comes from the signed-in session, not a hardcoded name. This
  // header previously always read "Arpan K. / admin@corp.io / AK" regardless of
  // who was logged in.
  const user = useCurrentUser();

  // The saved recipient comes from the server; the input is a draft until saved.
  const { data: recipient } = useAlertRecipient();
  const saveRecipient = useSaveAlertRecipient();
  const { data: demo } = useDemoStatus();
  const [emailDraft, setEmailDraft] = useState('');
  useEffect(() => {
    setEmailDraft(recipient?.email ?? '');
  }, [recipient?.email]);

  const currentRoute = routeLabels[location.pathname] ?? { title: 'CloudSentinel', description: '' };
  const tone = wsTone[wsStatus];

  const initials = user
    ? user.username.slice(0, 2).toUpperCase()
    : '—';

  // Saved explicitly, once, rather than on every keystroke; the server's
  // validation error is shown if the address is rejected.
  const handleEmailSave = (e: React.FormEvent) => {
    e.preventDefault();
    const email = emailDraft.trim();
    if (email && email !== recipient?.email) saveRecipient.mutate(email);
  };

  const handleLogout = async () => {
    try {
      // Ends the server-side session so its tokens stop working immediately.
      const token = localStorage.getItem('cs-token');
      await fetch(`${BASE_URL}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // Signing out locally matters more than the server acknowledging it.
    }
    localStorage.removeItem('cs-token');
    localStorage.removeItem('cs-user');
    // The next person to sign in must not be shown this account's data.
    queryClient.clear();
    toast.success('Signed out.');
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleMobileNav}
          className="lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </Button>

        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold leading-none text-foreground">{currentRoute.title}</h1>
          {currentRoute.description && (
            <p className="mt-0.5 truncate text-xs text-foreground-muted">{currentRoute.description}</p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2"
              aria-label={`Event stream: ${tone.label}`}
            >
              <span className={cn('h-2 w-2 shrink-0 rounded-full', tone.dot)} aria-hidden="true" />
              <span className="hidden text-xs font-medium sm:inline">{tone.label}</span>
            </Button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="text-xs font-bold text-foreground-subtle">
              Event stream
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {wsStatus === 'connected' ? (
              <DropdownMenuItem onClick={disconnect} className="gap-2 text-xs text-destructive">
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                Disconnect
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={connect} className="gap-2 text-xs text-success">
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                Connect
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-bold text-foreground-subtle">
              Alert recipient
            </DropdownMenuLabel>
            {demo?.enabled ? (
              <p className="px-2 pb-2 pt-1 text-xs text-foreground-muted">Alert emails are off in the demo.</p>
            ) : <form
              className="flex gap-1.5 px-2 pb-2 pt-1"
              onSubmit={handleEmailSave}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <label htmlFor="alert-email" className="sr-only">Alert recipient email</label>
              <input
                id="alert-email"
                type="email"
                required
                placeholder="alerts@example.com"
                value={emailDraft}
                onChange={(e) => setEmailDraft(e.target.value)}
                className="min-w-0 flex-1 rounded-sm border border-border bg-surface-sunken px-2 py-1.5 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
              />
              <Button
                type="submit"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={saveRecipient.isPending || !emailDraft.trim() || emailDraft.trim() === recipient?.email}
              >
                Save
              </Button>
            </form>}
          </DropdownMenuContent>
        </DropdownMenu>

        <ThemeToggle />

        <div className="mx-1 h-6 w-px bg-border" aria-hidden="true" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className="flex items-center gap-2 rounded-md px-2 py-1 transition-colors duration-fast hover:bg-surface-sunken"
            >
              <Avatar className="h-7 w-7 border border-border">
                <AvatarFallback className="bg-primary text-xs font-bold text-primary-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="hidden text-left sm:block">
                <span className="block text-xs font-semibold leading-none text-foreground">
                  {user?.username ?? 'Not signed in'}
                </span>
                <span className="mt-0.5 block text-xs leading-none text-foreground-muted">
                  {user?.role ?? '—'}
                </span>
              </span>
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="font-normal">
              <p className="text-sm font-medium text-foreground">{user?.username ?? 'Unknown'}</p>
              <p className="text-xs text-foreground-muted">{user?.role ?? 'No role'}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="cursor-pointer" onClick={() => navigate('/account')}>
              Account security
            </DropdownMenuItem>
            <DropdownMenuItem className="cursor-pointer text-destructive" onClick={handleLogout}>
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
