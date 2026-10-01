// ============================================================
// Security Types for CloudSentinel
// ============================================================

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type ThreatStatus = 'active' | 'investigating' | 'resolved' | 'dismissed';
export type PolicyStatus = 'enabled' | 'disabled' | 'pending';
export type AttestationStatus = 'pass' | 'fail' | 'pending' | 'skip';
export type ComplianceFramework = 'soc2' | 'iso27001' | 'pci-dss' | 'hipaa';
export type PqcAlgorithmStatus = 'deployed' | 'testing' | 'planned' | 'deprecated';

// ---- Overview -----------------------------------------------
/**
 * Headline metrics.
 *
 * A `null` means the platform has nothing to measure — no registered workloads,
 * no prior period to compare against. Nulls render as "—" and suppress the
 * trend indicator; they are never coerced to 0, which would read as a real
 * measurement of zero.
 */
export interface OverviewStats {
  activeThreats: number;
  activeThreatsChange: number | null;
  policiesEnforced: number;
  policiesEnforcedChange: number | null;
  attestationHealth: number | null;
  attestationHealthChange: number | null;
  pqcCoverage: number | null;
  pqcCoverageChange: number | null;
  activeSessions: number;
}

export interface ActivityEvent {
  id: string;
  type: 'threat' | 'policy' | 'attestation' | 'compliance' | 'pqc' | 'user';
  message: string;
  timestamp: string;
  severity?: Severity;
  actor?: string;
}

export interface ThreatTimelinePoint {
  date: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

// ---- Threats ------------------------------------------------
/** See ThreatEvent in types/api.ts — nulls mean "the source did not report this". */
export interface Threat {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  status: ThreatStatus;
  sourceIp: string | null;
  destinationIp: string | null;
  protocol: string | null;
  category: string;
  detectedAt: string;
  updatedAt: string;
  affectedResources: string[];
  mitreTactic: string | null;
  riskScore: number | null;
  lat: number | null;
  lng: number | null;
  region: string | null;
  country: string | null;
  trustScore: number | null;
  targetWorkload: string | null;
  source: 'aws-guardduty' | 'gcp-pubsub' | 'manual';
}

// ---- ZTA Policies -------------------------------------------
export type PolicyType = 'network' | 'identity' | 'device' | 'data' | 'workload';

export interface ZtaPolicy {
  id: string;
  name: string;
  description: string;
  type: PolicyType;
  status: PolicyStatus;
  enforcementMode: 'enforce' | 'monitor' | 'disabled';
  affectedResources: number;
  lastEvaluated: string;
  createdAt: string;
  ruleCount: number;
  violations: number;
}

// ---- Attestation --------------------------------------------
export interface AttestationRecord {
  id: string;
  resourceName: string;
  resourceType: string;
  provider: 'aws' | 'gcp' | 'azure' | 'on-prem';
  status: AttestationStatus;
  controlId: string;
  controlName: string;
  lastChecked: string;
  nextCheck: string;
  evidence?: string;
  remediationSteps?: string;
}

export interface AttestationSummary {
  totalControls: number;
  passing: number;
  failing: number;
  pending: number;
  skipped: number;
  /** Null when nothing has been verified. Never defaults to 100. */
  healthScore: number | null;
  /** Whether a real attestation provider is connected. */
  configured: boolean;
  provider: string | null;
  requires: string[];
  detail: string;
}

// ---- PQC Status ---------------------------------------------
export interface PqcAlgorithm {
  id: string;
  name: string;
  shortName: string;
  type: 'kem' | 'signature' | 'hash';
  nistStatus: 'standardized' | 'selected' | 'candidate' | 'alternate';
  deploymentStatus: PqcAlgorithmStatus;
  migrationProgress: number;
  affectedSystems: number;
  keySize: string;
  securityLevel: 1 | 2 | 3 | 4 | 5;
  description: string;
}

export interface PqcMigrationTask {
  id: string;
  system: string;
  algorithm: string;
  currentAlgorithm: string;
  targetAlgorithm: string;
  progress: number;
  dueDate: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  owner: string;
}

// ---- Compliance ---------------------------------------------
export interface ComplianceControl {
  id: string;
  controlId: string;
  controlName: string;
  category: string;
  framework: ComplianceFramework;
  status: 'compliant' | 'non-compliant' | 'partial' | 'not-applicable';
  score: number;
  maxScore: number;
  lastAssessed: string;
  evidence: string;
  remediationDue?: string;
}

export interface ComplianceFrameworkSummary {
  framework: ComplianceFramework;
  displayName: string;
  /** Null when no controls are assessed for the framework. */
  overallScore: number | null;
  totalControls: number;
  compliant: number;
  nonCompliant: number;
  partial: number;
  notApplicable: number;
  /** Most recent recorded assessment, or null if none. */
  lastAudit: string | null;
  /** Always null: the platform has no audit schedule. */
  nextAudit: string | null;
  certificationStatus: 'certified' | 'in-progress' | 'not-started' | 'expired';
}
