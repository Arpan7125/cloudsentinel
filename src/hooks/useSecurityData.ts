import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { 
  Threat,  
  ComplianceControl, 
  OverviewStats, 
  ThreatTimelinePoint, 
  ActivityEvent, 
  ZtaPolicy, 
  AttestationSummary, 
  AttestationRecord, 
  PqcMigrationTask, 
  ComplianceFrameworkSummary 
} from '@/types/security';

export function useOverviewStats() {
  return useQuery({
    queryKey: ['overview', 'stats'],
    queryFn: () => apiClient<OverviewStats>('/overview/stats'),
    refetchInterval: 15 * 1000, // poll stats every 15s to capture dynamic engine score drift
  });
}

export function useThreatTimeline() {
  return useQuery({
    queryKey: ['overview', 'timeline'],
    queryFn: () => apiClient<ThreatTimelinePoint[]>('/overview/timeline'),
    staleTime: 30 * 1000,
  });
}

export function useActivityEvents() {
  return useQuery({
    queryKey: ['overview', 'activity'],
    queryFn: () => apiClient<ActivityEvent[]>('/overview/activity'),
    refetchInterval: 10 * 1000,
  });
}

export function useThreats() {
  return useQuery({
    queryKey: ['threats'],
    queryFn: () => apiClient<Threat[]>('/threats'),
    staleTime: 15 * 1000,
  });
}

export function useZtaPolicies() {
  return useQuery({
    queryKey: ['zta-policies'],
    queryFn: () => apiClient<ZtaPolicy[]>('/policies'),
    staleTime: 30 * 1000,
  });
}

export function useAttestationSummary() {
  return useQuery({
    queryKey: ['attestation', 'summary'],
    queryFn: () => apiClient<AttestationSummary>('/attestation/summary'),
    staleTime: 20 * 1000,
  });
}

export function useAttestationRecords() {
  return useQuery({
    queryKey: ['attestation', 'records'],
    queryFn: () => apiClient<AttestationRecord[]>('/attestation/records'),
    staleTime: 20 * 1000,
  });
}

/**
 * Mean trust sub-scores across active sessions, computed by the ZTA engine.
 * All fields are null when there are no active sessions.
 */
export function useTrustPosture() {
  return useQuery({
    queryKey: ['sessions', 'posture'],
    queryFn: () =>
      apiClient<{
        sessionCount: number;
        identity: number | null;
        device: number | null;
        behavior: number | null;
        network: number | null;
        total: number | null;
      }>('/sessions/posture'),
    refetchInterval: 30 * 1000,
    staleTime: 15 * 1000,
  });
}

export function usePqcMigrationTasks() {
  return useQuery({
    queryKey: ['pqc', 'migration'],
    queryFn: () => apiClient<PqcMigrationTask[]>('/pqc/migration'),
    staleTime: 60 * 1000,
  });
}

export function useComplianceSummaries() {
  return useQuery({
    queryKey: ['compliance', 'summaries'],
    queryFn: () => apiClient<ComplianceFrameworkSummary[]>('/compliance/summaries'),
    staleTime: 45 * 1000,
  });
}

export function useComplianceControls() {
  return useQuery({
    queryKey: ['compliance', 'controls'],
    queryFn: () => apiClient<ComplianceControl[]>('/compliance'),
    staleTime: 45 * 1000,
  });
}
