import { create } from 'zustand';

/**
 * Client-only UI state.
 *
 * This store deliberately holds no security data. It previously mirrored the
 * whole domain — threats, policies, attestation records, PQC algorithms — with
 * hardcoded defaults (`ztaTrustScore: 82`, sub-scores 85/80/88/75) that would
 * render before, and sometimes instead of, the real values from the API.
 *
 * React Query is the single source of truth for server data. Anything that
 * comes from the backend belongs in a query, not here.
 */
interface SecurityUiState {
  /** Live WebSocket connection state, shown in the header. */
  wsStatus: 'connected' | 'reconnecting' | 'disconnected';
  setWsStatus: (status: 'connected' | 'reconnecting' | 'disconnected') => void;
}

export const useSecurityStore = create<SecurityUiState>()((set) => ({
  wsStatus: 'disconnected',
  setWsStatus: (status) => set({ wsStatus: status }),
}));
