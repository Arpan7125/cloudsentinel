import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useSecurityStore } from '@/store/useSecurityStore';
import { toast } from 'sonner';
import type {
  ThreatEvent,
  TrustSession,
  TEEWorkload,
  PQCService,
  PqcAlgorithmInfo,
  PqcHandshakeResult,
  AnomalyFinding,
  OutcomeTally,
  HeuristicAssessment,
  IntegrationStatus,
  PolicySimulationRequest,
  PolicySimulationResponse,
  SessionRevocationResponse,
  AttestationVerifyResponse,
  WorkloadCreateRequest,
  PqcServiceCreateRequest,
  PqcServiceUpdateRequest,
  ComplianceControlCreateRequest,
  PolicyCreateRequest,
  MfaStatus,
  MfaSetupResponse,
  MfaRecoveryCodesResponse,
  GoogleLinkStatus,
} from '@/types/api';
import type { ComplianceControl, ComplianceFrameworkSummary, ZtaPolicy } from '@/types/security';

/** One row of the audit trail. */
export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  outcome: 'SUCCESS' | 'FAILURE';
  ipAddress: string | null;
  requestId: string | null;
  meta: Record<string, unknown>;
}

// ============================================================
// Queries
// ============================================================

export function useThreats() {
  return useQuery({
    queryKey: ['threats'],
    queryFn: () => apiClient<ThreatEvent[]>('/threats'),
    staleTime: 15 * 1000,
    refetchInterval: 30 * 1000,
    retry: 2,
  });
}

export function useSessions() {
  return useQuery({
    queryKey: ['sessions'],
    queryFn: () => apiClient<TrustSession[]>('/sessions'),
    staleTime: 20 * 1000,
    refetchInterval: 30 * 1000,
    retry: 2,
  });
}

export function useWorkloads() {
  return useQuery({
    queryKey: ['workloads'],
    queryFn: () => apiClient<TEEWorkload[]>('/workloads'),
    staleTime: 15 * 1000,
    refetchInterval: 20 * 1000,
    retry: 2,
  });
}

/**
 * Whether TEE remote attestation is connected. Every attestation surface reads
 * this before rendering anything that could be mistaken for a verdict.
 */
export function useAttestationIntegration() {
  return useQuery({
    queryKey: ['attestation-integration'],
    queryFn: () => apiClient<IntegrationStatus>('/workloads/attestation-status'),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

/** Algorithms this build can actually execute. */
export function usePqcAlgorithms() {
  return useQuery({
    queryKey: ['pqc-algorithms'],
    queryFn: () => apiClient<PqcAlgorithmInfo[]>('/pqc/algorithms'),
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
}

/** Services the operator registered for migration tracking. Empty by default. */
export function usePqcInventory() {
  return useQuery({
    queryKey: ['pqc-inventory'],
    queryFn: () => apiClient<PQCService[]>('/pqc/inventory'),
    staleTime: 60 * 1000,
    retry: 1,
  });
}

export function useZtaPoliciesList() {
  return useQuery({
    queryKey: ['zta-policies'],
    queryFn: () => apiClient<ZtaPolicy[]>('/policies'),
    staleTime: 30 * 1000,
    retry: 2,
  });
}

// Keys match useSecurityData so both hooks share one cache entry and a single
// invalidation of ['compliance'] refreshes every compliance view.
export function useComplianceSummaries() {
  return useQuery({
    queryKey: ['compliance', 'summaries'],
    queryFn: () => apiClient<ComplianceFrameworkSummary[]>('/compliance/summaries'),
    staleTime: 45 * 1000,
    retry: 2,
  });
}

export function useComplianceControls() {
  return useQuery({
    queryKey: ['compliance', 'controls'],
    queryFn: () => apiClient<ComplianceControl[]>('/compliance'),
    staleTime: 45 * 1000,
    retry: 2,
  });
}

export function usePredictions() {
  return useQuery({
    queryKey: ['predictions'],
    queryFn: () => apiClient<AnomalyFinding[]>('/predictions'),
    staleTime: 10 * 1000,
    refetchInterval: 15 * 1000,
    retry: 2,
  });
}

/** Reviewed-outcome tallies. Not precision/recall — see PredictionRepository. */
export function useOutcomeTally() {
  return useQuery({
    queryKey: ['prediction-outcomes'],
    queryFn: () => apiClient<OutcomeTally>('/predictions/outcomes'),
    staleTime: 30 * 1000,
    retry: 2,
  });
}

/** Records whether a finding matched what the analyst found. */
export function useReviewFinding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: AnomalyFinding['actualOutcome'] }) =>
      apiClient<AnomalyFinding>(`/predictions/${id}/outcome`, { method: 'POST', body: JSON.stringify({ outcome }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['predictions'] });
      queryClient.invalidateQueries({ queryKey: ['prediction-outcomes'] });
    },
    onError: (error: Error) => {
      toast.error(`Could not save the review: ${error.message}`);
    },
  });
}

/** Live heuristic assessment, with the components that produced the score. */
export function useHeuristicAssessment() {
  return useQuery({
    queryKey: ['prediction-assessment'],
    queryFn: () => apiClient<HeuristicAssessment>('/predictions/assessment'),
    refetchInterval: 30 * 1000,
    retry: 2,
  });
}

export function useAuditLogs(filters?: { actor?: string; action?: string; limit?: number }) {
  const queryParams = new URLSearchParams();
  if (filters?.actor) queryParams.append('actor', filters.actor);
  if (filters?.action) queryParams.append('action', filters.action);
  if (filters?.limit) queryParams.append('limit', String(filters.limit));

  const queryStr = queryParams.toString();
  const path = `/audit${queryStr ? `?${queryStr}` : ''}`;

  return useQuery({
    queryKey: ['audit-logs', filters],
    // The audit endpoint returns { items, total } rather than a bare array.
    // Typing it as an array made `logs.map` throw on the Audit Log page.
    queryFn: () => apiClient<{ items: AuditEntry[]; total: number }>(path),
    staleTime: 10 * 1000,
    refetchInterval: 15 * 1000,
    retry: 2,
  });
}

/** Whether the signed-in account has a TOTP second factor. */
export function useMfaStatus() {
  return useQuery({
    queryKey: ['mfa'],
    queryFn: () => apiClient<MfaStatus>('/auth/mfa'),
    staleTime: 60 * 1000,
  });
}

/** Whether the signed-in account is linked to a Google account. */
export function useGoogleLink() {
  return useQuery({
    queryKey: ['google-link'],
    queryFn: () => apiClient<GoogleLinkStatus>('/auth/google'),
    staleTime: 60 * 1000,
  });
}

/** Whether the device posture agent can report to this server. */
export function useDevicePostureStatus() {
  return useQuery({
    queryKey: ['device-posture-status'],
    queryFn: () => apiClient<{ configured: boolean; requires: string[]; detail: string }>('/device-posture/status'),
    staleTime: 5 * 60 * 1000,
  });
}

/** The saved alert recipient, or null if none is configured. */
/** Whether this server is the public demo (sample data, one private copy per visitor). */
export function useDemoStatus() {
  return useQuery({
    queryKey: ['demo', 'status'],
    queryFn: () => apiClient<{ enabled: boolean; idleMinutes?: number }>('/demo/status'),
    staleTime: Infinity,
    retry: 2,
  });
}

/** Asks the demo server to send the next sample cloud finding. */
export function useSendSampleEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    // The threat itself arrives, and is announced, over the event stream.
    mutationFn: () => apiClient<{ title: string }>('/demo/event', { method: 'POST' }),
    onSuccess: ({ title }) => {
      if (useSecurityStore.getState().wsStatus === 'connected') return;
      queryClient.invalidateQueries({ queryKey: ['threats'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      toast.info(`Finding received: ${title}`, { description: 'The live event stream is disconnected.' });
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

export function useAlertRecipient() {
  return useQuery({
    queryKey: ['config', 'alert-recipient'],
    queryFn: () => apiClient<{ email: string | null }>('/config'),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

// ============================================================
// Mutations
// ============================================================

export function useChangePassword() {
  return useMutation({
    mutationFn: async (payload: { currentPassword: string; newPassword: string }) =>
      apiClient<{ changed: boolean; otherSessionsEnded: number }>('/auth/password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      toast.success(
        data.otherSessionsEnded > 0
          ? `Password changed. ${data.otherSessionsEnded} other session${data.otherSessionsEnded === 1 ? ' was' : 's were'} signed out.`
          : 'Password changed.'
      );
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/** Sends the browser to Google to link the signed-in account; Google returns it to /account. */
export function useStartGoogleLink() {
  return useMutation({
    mutationFn: async () =>
      apiClient<{ url: string }>('/auth/google/start', { method: 'POST', body: JSON.stringify({ mode: 'link' }) }),
    onSuccess: ({ url }) => {
      window.location.assign(url);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

export function useUnlinkGoogle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => apiClient<GoogleLinkStatus>('/auth/google', { method: 'DELETE' }),
    onSuccess: (status) => {
      queryClient.setQueryData(['google-link'], status);
      toast.success('Google account unlinked. Sign in with your password from now on.');
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

export function useBeginMfaSetup() {
  return useMutation({
    mutationFn: async () => apiClient<MfaSetupResponse>('/auth/mfa/setup', { method: 'POST' }),
    onError: (error: Error) => {
      toast.error(`Could not start setup: ${error.message}`);
    },
  });
}

export function useConfirmMfa(action: 'enable' | 'disable') {
  const queryClient = useQueryClient();
  return useMutation({
    // Enabling also returns the new recovery codes; disabling returns the status only.
    mutationFn: async (code: string) =>
      apiClient<MfaStatus & { recoveryCodes?: string[] }>(`/auth/mfa/${action}`, { method: 'POST', body: JSON.stringify({ code }) }),
    onSuccess: (data) => {
      const status: MfaStatus = { enabled: data.enabled, method: data.method, recoveryCodesRemaining: data.recoveryCodesRemaining };
      queryClient.setQueryData(['mfa'], status);
      toast.success(
        status.enabled
          ? 'Two-factor authentication is on. It applies from your next sign-in.'
          : 'Two-factor authentication is off.'
      );
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/** Replaces all recovery codes; needs a current authenticator code or one recovery code. */
export function useRegenerateRecoveryCodes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) =>
      apiClient<MfaRecoveryCodesResponse>('/auth/mfa/recovery-codes', { method: 'POST', body: JSON.stringify({ code }) }),
    onSuccess: (data) => {
      const status: MfaStatus = { enabled: data.enabled, method: data.method, recoveryCodesRemaining: data.recoveryCodesRemaining };
      queryClient.setQueryData(['mfa'], status);
      toast.success('New recovery codes generated. The old ones no longer work.');
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

export function useSaveAlertRecipient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (email: string) =>
      apiClient<{ email: string }>('/config', { method: 'POST', body: JSON.stringify({ email }) }),
    onSuccess: (data) => {
      queryClient.setQueryData(['config', 'alert-recipient'], { email: data.email });
      toast.success(`Alerts will be sent to ${data.email}.`);
    },
    onError: (error: Error) => {
      toast.error(`Could not save the alert recipient: ${error.message}`);
    },
  });
}

export function useCreatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: PolicyCreateRequest) =>
      apiClient<ZtaPolicy>('/policies', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (policy) => {
      queryClient.invalidateQueries({ queryKey: ['zta-policies'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      toast.success(`Policy "${policy.name}" created.`);
    },
    onError: (error: Error) => {
      toast.error(`Could not create policy: ${error.message}`);
    },
  });
}

export function useRegisterWorkload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: WorkloadCreateRequest) =>
      apiClient<TEEWorkload>('/workloads', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (workload) => {
      queryClient.invalidateQueries({ queryKey: ['workloads'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      toast.success(`Workload "${workload.name}" registered.`);
    },
    onError: (error: Error) => {
      toast.error(`Could not register workload: ${error.message}`);
    },
  });
}

export function useRegisterPqcService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: PqcServiceCreateRequest) =>
      apiClient<PQCService>('/pqc/inventory', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (service) => {
      queryClient.invalidateQueries({ queryKey: ['pqc-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      toast.success(`"${service.name}" added to the migration inventory.`);
    },
    onError: (error: Error) => {
      toast.error(`Could not add service: ${error.message}`);
    },
  });
}

export function useUpdatePqcService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }: PqcServiceUpdateRequest & { id: string }) =>
      apiClient<PQCService>(`/pqc/inventory/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: (service) => {
      queryClient.invalidateQueries({ queryKey: ['pqc-inventory'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      toast.success(`"${service.name}" updated to ${service.migrationProgress}%.`);
    },
    onError: (error: Error) => {
      toast.error(`Could not update service: ${error.message}`);
    },
  });
}

export function useCreateComplianceControl() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ComplianceControlCreateRequest) =>
      apiClient<ComplianceControl>('/compliance', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (control) => {
      queryClient.invalidateQueries({ queryKey: ['compliance'] });
      toast.success(`Assessment for ${control.controlId} recorded.`);
    },
    onError: (error: Error) => {
      toast.error(`Could not record assessment: ${error.message}`);
    },
  });
}

/** Runs real ML-KEM-768 and ML-DSA-65 operations on the server. */
export function useRunPqcHandshake() {
  return useMutation({
    mutationFn: async (message?: string) =>
      apiClient<PqcHandshakeResult>('/pqc/handshake', {
        method: 'POST',
        body: JSON.stringify(message ? { message } : {}),
      }),
    onError: (error: Error) => {
      toast.error(`Post-quantum operation failed: ${error.message}`);
    },
  });
}

export function useSimulatePolicy() {
  return useMutation({
    mutationFn: async (payload: PolicySimulationRequest) =>
      apiClient<PolicySimulationResponse>('/policies/simulate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      toast.success(
        `Evaluated ${data.sessionsEvaluated} active session${data.sessionsEvaluated === 1 ? '' : 's'}: `
        + `${data.sessionsDenied} would be denied at trust score ≥ ${data.minTrustScore}.`
      );
    },
    onError: (error: Error) => {
      toast.error(`Policy evaluation failed: ${error.message}`);
    },
  });
}

/** Persists an enable/disable so the toggle reflects real state. */
export function useSetPolicyStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'enabled' | 'disabled' }) =>
      apiClient<unknown>(`/policies/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['zta-policies'] });
    },
    onError: (error: Error) => {
      toast.error(`Could not change policy status: ${error.message}`);
    },
  });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) =>
      apiClient<SessionRevocationResponse>(`/sessions/${sessionId}/revoke`, { method: 'POST' }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast.success(`Session ${data.sessionId} revoked.`);
    },
    onError: (error: Error) => {
      toast.error(`Session revocation failed: ${error.message}`);
    },
  });
}

/**
 * Requests remote attestation for a workload.
 *
 * Reports the server's real answer. With no provider connected that is
 * `status: 'unavailable'`, surfaced as a warning — never a success toast.
 */
export function useVerifyAttestation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (workloadId: string) =>
      apiClient<AttestationVerifyResponse>(`/workloads/${workloadId}/refresh`, { method: 'POST' }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['workloads'] });
      if (data.verified) {
        toast.success('Attestation quote verified against the manufacturer root of trust.');
      } else {
        toast.warning('Attestation unavailable', { description: data.reason });
      }
    },
    onError: (error: Error) => {
      toast.error(`Attestation request failed: ${error.message}`);
    },
  });
}

export function useResolveThreat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (threatId: string) =>
      apiClient<ThreatEvent>(`/threats/${threatId}/resolve`, { method: 'POST' }),
    onSuccess: (threat) => {
      queryClient.invalidateQueries({ queryKey: ['threats'] });
      toast.success('Threat marked resolved', { id: `resolved-${threat.id}` });
    },
    onError: (error: Error) => {
      toast.error(`Failed to resolve threat: ${error.message}`);
    },
  });
}
