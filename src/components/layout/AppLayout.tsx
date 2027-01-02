import { Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { DemoBanner } from './DemoBanner';
import { useTheme } from '@/hooks/useTheme';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useApiStore } from '@/store/useApiStore';

export function AppLayout() {
  useTheme();
  useWebSocket();

  const location = useLocation();
  const isApiLoading = useApiStore((state) => state.activeRequestsCount > 0);

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      {/*
        Indeterminate request indicator. Driven by a token-styled CSS keyframe
        in index.css rather than an injected <style> block, and hidden from
        assistive tech since each page already announces its own loading state.
      */}
      {isApiLoading && (
        <div className="fixed inset-x-0 top-0 z-50 h-0.5 bg-primary/15" aria-hidden="true">
          <div className="h-full w-full origin-left animate-[api-progress_1.5s_linear_infinite] bg-primary" />
        </div>
      )}

      {/* Bypass link for keyboard users, visible only when focused. */}
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-surface focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:shadow-overlay"
      >
        Skip to main content
      </a>

      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header />
        <DemoBanner className="flex border-b border-border bg-surface px-4 py-3 max-sm:flex-col max-sm:items-start max-sm:gap-2 lg:hidden" />

        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {/* `mode="wait"` keyed on pathname gives each route a clean
                enter/exit instead of cross-fading two pages at once. */}
            <AnimatePresence mode="wait" initial={false}>
              <div key={location.pathname}>
                <Outlet />
              </div>
            </AnimatePresence>
          </div>
        </main>
      </div>
    </div>
  );
}
