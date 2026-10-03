import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AppState {
  /**
   * Desktop rail width only. `true` shows the icon-only rail at `lg` and above.
   * Persisted, because it is a layout preference.
   */
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;

  /**
   * Mobile overlay drawer, tracked separately from `sidebarCollapsed`.
   *
   * These were previously the same flag, which meant the desktop default
   * ("rail expanded", `sidebarCollapsed: false`) also read as "drawer open" on
   * a phone — so the drawer covered the page on every mobile load. Not
   * persisted: a drawer should never be open on first paint.
   */
  mobileNavOpen: boolean;
  toggleMobileNav: () => void;
  setMobileNavOpen: (open: boolean) => void;

  // Theme
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

      mobileNavOpen: false,
      toggleMobileNav: () => set((s) => ({ mobileNavOpen: !s.mobileNavOpen })),
      setMobileNavOpen: (open) => set({ mobileNavOpen: open }),

      // Theme — light by default; it holds contrast better on projectors.
      theme: 'light',
      toggleTheme: () =>
        set((s) => {
          const next = s.theme === 'dark' ? 'light' : 'dark';
          document.documentElement.classList.toggle('dark', next === 'dark');
          return { theme: next };
        }),
      setTheme: (theme) => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
        set({ theme });
      },
      // A `notificationCount: 5` default lived here and drove a badge showing
      // five unread alerts on a freshly loaded app. Removed — there is no
      // notification store to count.
    }),
    {
      name: 'cloudsentinel-app-state',
      // mobileNavOpen is deliberately excluded: reloading a page must never
      // restore an open overlay drawer.
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        theme: state.theme,
      }),
    }
  )
);
