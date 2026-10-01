import { create } from 'zustand';

interface ApiState {
  activeRequestsCount: number;
  incrementActiveRequests: () => void;
  decrementActiveRequests: () => void;
  isGlobalLoading: () => boolean;
}

export const useApiStore = create<ApiState>()((set, get) => ({
  activeRequestsCount: 0,
  incrementActiveRequests: () =>
    set((state) => ({ activeRequestsCount: state.activeRequestsCount + 1 })),
  decrementActiveRequests: () =>
    set((state) => ({ activeRequestsCount: Math.max(0, state.activeRequestsCount - 1) })),
  isGlobalLoading: () => get().activeRequestsCount > 0,
}));
