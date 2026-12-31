import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, ShieldAlert, Lock, BadgeCheck, KeyRound, ClipboardCheck,
  ChevronLeft, Shield, Users, Cpu, Brain, History, X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DURATION, EASE_OUT } from '@/lib/motion';

const navItems = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/threats', label: 'Threats', icon: ShieldAlert },
  { to: '/zta-policies', label: 'ZTA Policies', icon: Lock },
  { to: '/attestation', label: 'Attestation', icon: BadgeCheck },
  { to: '/sessions', label: 'Sessions', icon: Users },
  { to: '/workloads', label: 'TEE Workloads', icon: Cpu },
  { to: '/pqc-status', label: 'PQC Status', icon: KeyRound },
  { to: '/compliance', label: 'Compliance', icon: ClipboardCheck },
  { to: '/predictions', label: 'Anomaly Detection', icon: Brain },
  { to: '/audit-log', label: 'Audit Log', icon: History },
];

/**
 * Primary navigation.
 *
 * Below `lg` it is an overlay drawer (`mobileNavOpen`, never persisted); at `lg`
 * and above it is a persistent rail whose width follows `sidebarCollapsed`.
 *
 * Two flags, because they mean different things. Previously one flag drove
 * both, and the same 64px rail rendered at every breakpoint — so on a phone the
 * hamburger only narrowed the rail further, the labels were unreachable, and
 * the desktop default of "rail expanded" also read as "drawer open" on load.
 */
export function Sidebar() {
  const { sidebarCollapsed, toggleSidebar, mobileNavOpen, setMobileNavOpen } = useAppStore();
  const location = useLocation();
  const reduced = useReducedMotion() ?? false;

  const drawerRef = useRef<HTMLElement>(null);

  // The open drawer holds keyboard focus; Escape dismisses it and gives focus back.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const focusable = () => [...(drawerRef.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])];
    focusable()[0]?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
      if (e.key !== 'Tab') return;
      const items = focusable();
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || !drawerRef.current?.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      opener?.focus();
    };
  }, [mobileNavOpen, setMobileNavOpen]);

  // Navigating dismisses the drawer.
  useEffect(() => {
    setMobileNavOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const nav = (collapsed: boolean) => (
    <ScrollArea className="flex-1 py-3">
      <nav aria-label="Main navigation" className="flex flex-col gap-1 px-2">
        {navItems.map(({ to, label, icon: Icon }) => {
          const isActive = location.pathname.startsWith(to);
          const link = (
            <NavLink
              key={to}
              to={to}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium',
                'transition-colors duration-fast ease-standard',
                isActive
                  ? 'bg-primary-soft text-primary'
                  : 'text-foreground-muted hover:bg-surface-sunken hover:text-foreground',
                collapsed && 'justify-center px-2'
              )}
            >
              <Icon className={cn('shrink-0', collapsed ? 'h-5 w-5' : 'h-4 w-4')} aria-hidden="true" />
              {!collapsed && <span className="truncate">{label}</span>}
            </NavLink>
          );

          return collapsed ? (
            <Tooltip key={to} delayDuration={0}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right">{label}</TooltipContent>
            </Tooltip>
          ) : (
            link
          );
        })}
      </nav>
    </ScrollArea>
  );

  const brand = (collapsed: boolean, onClose?: () => void) => (
    <div
      className={cn(
        'flex h-14 shrink-0 items-center border-b border-border px-4',
        collapsed ? 'justify-center' : 'justify-between gap-3'
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary">
          <Shield className="h-4 w-4 text-primary-foreground" aria-hidden="true" />
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold leading-none text-foreground">CloudSentinel</span>
            <span className="mt-0.5 block text-xs leading-none text-foreground-muted">Security Platform</span>
          </span>
        )}
      </div>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation"
          className="rounded-md p-1 text-foreground-muted hover:bg-surface-sunken hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <>
      {/* Persistent rail, lg and up. */}
      <aside
        className={cn(
          'hidden shrink-0 flex-col border-r border-border bg-surface lg:flex',
          'transition-[width] duration-base ease-standard',
          sidebarCollapsed ? 'w-16' : 'w-60'
        )}
      >
        {brand(sidebarCollapsed)}
        {nav(sidebarCollapsed)}

        <div className="shrink-0 border-t border-border p-2">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium',
              'text-foreground-muted transition-colors duration-fast hover:bg-surface-sunken hover:text-foreground',
              sidebarCollapsed && 'justify-center px-2'
            )}
          >
            <ChevronLeft
              className={cn('h-4 w-4 shrink-0 transition-transform duration-base', sidebarCollapsed && 'rotate-180')}
              aria-hidden="true"
            />
            {!sidebarCollapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {/* Overlay drawer, below lg. */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0 : DURATION.fast }}
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 z-30 bg-foreground/40"
              aria-hidden="true"
            />

            <motion.aside
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              initial={reduced ? { opacity: 0 } : { x: '-100%' }}
              animate={reduced ? { opacity: 1 } : { x: 0 }}
              exit={reduced ? { opacity: 0 } : { x: '-100%' }}
              transition={{ duration: reduced ? DURATION.fast : DURATION.base, ease: EASE_OUT }}
              className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-surface shadow-overlay"
            >
              {brand(false, () => setMobileNavOpen(false))}
              {nav(false)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
