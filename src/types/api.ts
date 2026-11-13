import type { Severity, ThreatStatus, ComplianceFramework } from './security';

/**
 * A threat as ingested from a cloud provider.
 *
 * Fields the source event did not report are `null`. They are deliberately not
 * optional-with-a-default: the UI must distinguish "the provider reported no
 * source IP" from "the source IP is 0.0.0.0", and must never fill the gap.
 */
export interface ThreatEvent {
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
  /** Which ingestion path produced this row. */
  source: 'aws-guardduty' | 'gcp-pubsub' | 'manual';
}

export interface TrustSession {
  id: string;
  username: string;
  email: string;
  ipAddress: string;
  location: string | null;
  deviceStatus: 'compliant' | 'non-compliant';
  mfaStatus: 'verified' | 'skipped' | 'none';
  mfaMethod: string;
  edrActive: boolean;
  diskEncrypted: boolean;
  osPatch: string;
  networkSegment: string;
  ipReputation: string;
  geoVelocity: number;
  /** Weighted total computed by the ZTA engine from the attributes above. */
  trustScore: number;
  /** The four components the total is derived from. */
  subScores: { identity: number; device: number; behavior: number; network: number };
  status: 'active' | 'revoked';
  createdAt: string;
  expiresAt: string;
  /** Null until a device agent has reported posture for this session. */
  devicePosture: { source: string; hostname: string | null; reportedAt: string } | null;
}

export interface MfaStatus {
  enabled: boolean;
  method: 'TOTP' | null;
  /** Unused one-time recovery codes left (0 when MFA is off). */
  recoveryCodesRemaining: number;
}

/** Returned when MFA is turned on or recovery codes are replaced: the codes, shown once. */
export interface MfaRecoveryCodesResponse extends MfaStatus {
  recoveryCodes: string[];
}

/** The signed-in user's "Sign in with Google" link. */
export interface GoogleLinkStatus {
  configured: boolean;
  linked: boolean;
  email: string | null;
}

export interface MfaSetupResponse {
  secret: string;
  otpauthUri: string;
}

export interface TEEWorkload {
  id: string;
  name: string;
  type: 'enclave' | 'vm' | 'container';
  status: 'running' | 'stopped' | 'failed' | 'attested' | 'pending';
  provider: 'aws' | 'gcp' | 'azure' | 'intel-sgx';
  /** Null until an attestation provider has reported a measurement. */
  measurement: string | null;
  goldenHash: string | null;
  /** Null until the workload has been attested. */
  attestationHealth: number | null;
  cpuUsage: number | null;
  memoryUsage: number | null;
  lastAttested: string | null;
}

export interface WorkloadCreateRequest {
  name: string;
  type: TEEWorkload['type'];
  provider: TEEWorkload['provider'];
  goldenHash?: string;
}

export interface PQCService {
  id: string;
  name: string;
  shortName: string;
  type: 'kem' | 'signature' | 'hash';
  nistStatus: 'standardized' | 'selected' | 'candidate' | 'alternate';
  deploymentStatus: 'deployed' | 'testing' | 'planned' | 'deprecated';
  migrationProgress: number;
  affectedSystems: number;
  keySize: string;
  securityLevel: 1 | 2 | 3 | 4 | 5;
  description: string;
  lastAudited: string;
}

export interface PqcServiceCreateRequest {
  name: string;
  shortName: string;
  type: PQCService['type'];
  nistStatus: PQCService['nistStatus'];
  deploymentStatus: PQCService['deploymentStatus'];
  migrationProgress: number;
  keySize: string;
  securityLevel: number;
}

export interface PqcServiceUpdateRequest {
  migrationProgress: number;
  deploymentStatus: PQCService['deploymentStatus'];
}

export interface ComplianceControlCreateRequest {
  framework: ComplianceFramework;
  controlId: string;
  controlName: string;
  category: string;
  status: ComplianceControl['status'];
  score: number;
  maxScore: number;
  evidence?: string;
}

export interface PolicyCreateRequest {
  name: string;
  description: string;
  type: 'network' | 'identity' | 'device' | 'data' | 'workload';
  enforcementMode: 'enforce' | 'monitor';
  ruleCount: number;
}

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

/**
 * A finding from the heuristic anomaly scorer.
 *
 * `scorerVersion` names the rule set, not a model — nothing here is trained.
 */
export interface AnomalyFinding {
  id: string;
  timestamp: string;
  threatType: string;
  predictedSeverity: 'Low' | 'Medium' | 'High';
  confidence: number;
  actualOutcome: 'Matched' | 'Mismatched' | 'Pending';
  scorerVersion: string;
  actionTaken: string;
  scores: { network: number; identity: number; data: number };
}

/** Tallies of findings whose outcome has been reviewed. Not a model metric. */
export interface OutcomeTally {
  total: number;
  matched: number;
  mismatched: number;
  pending: number;
  reviewed: number;
  /** Share of reviewed findings that matched; null until something is reviewed. */
  agreementRate: number | null;
}

/** Live heuristic assessment with the components and weights that produced it. */
export type HeuristicAssessment =
  | { available: false; reason: string; inputs: { activeSessions: number; activeThreats: number } }
  | {
      available: true;
      score: number;
      components: { identity: number; network: number; data: number };
      weights: { identity: number; network: number; data: number };
      inputs: { activeSessions: number; activeThreats: number };
      finding: {
        label: string;
        dominantComponent: string;
        severity: string;
        recommendedAction: string;
      } | null;
    };

/** Whether an external integration is actually connected. */
export interface IntegrationStatus {
  configured: boolean;
  provider: string | null;
  requires: string[];
  detail: string;
}

// ---------------------------------------------------------------------------
// Post-quantum cryptography
// ---------------------------------------------------------------------------

export interface PqcAlgorithmInfo {
  id: string;
  name: string;
  standard: string;
  type: 'kem' | 'signature';
  securityCategory: number;
  library: string;
}

export interface PqcTranscriptLine {
  level: 'info' | 'success' | 'error';
  text: string;
}

/** Measurements from a real ML-KEM-768 / ML-DSA-65 run. */
export interface PqcHandshakeResult {
  ok: boolean;
  executedAt: string;
  kem: {
    algorithm: PqcAlgorithmInfo;
    secretsMatch: boolean;
    sizesBytes: { publicKey: number; secretKey: number; cipherText: number; sharedSecret: number };
    timingsMs: { keygen: number; encapsulate: number; decapsulate: number; total: number };
    sharedSecretPrefix: string;
  };
  signature: {
    algorithm: PqcAlgorithmInfo;
    message: string;
    signatureValid: boolean;
    tamperedRejected: boolean;
    sizesBytes: { publicKey: number; secretKey: number; signature: number };
    timingsMs: { keygen: number; sign: number; verify: number; total: number };
  };
  transcript: PqcTranscriptLine[];
}

// ---------------------------------------------------------------------------
// Request and response payloads
// ---------------------------------------------------------------------------

export interface PolicySimulationRequest {
  policyId: string;
  parameters: Record<string, unknown>;
}

/** Result of evaluating a policy against every active session. */
export interface PolicySimulationResponse {
  policyId: string;
  policyName: string;
  minTrustScore: number;
  sessionsEvaluated: number;
  sessionsDenied: number;
  deniedSessions: Array<{
    sessionId: string;
    username: string;
    trustScore: number;
    subScores: { identity: number; device: number; behavior: number; network: number };
  }>;
  evaluatedAt: string;
}

export interface SessionRevocationResponse {
  success: boolean;
  sessionId: string;
  revokedAt: string;
  status: 'revoked';
}

/**
 * Result of an attestation request. `verified` is false and `status` is
 * 'unavailable' whenever no provider is connected — there is no code path that
 * returns a pass without a verified quote.
 */
export interface AttestationVerifyResponse {
  workloadId: string;
  verified: boolean;
  status: 'verified' | 'failed' | 'unavailable';
  reason: string;
  requires: string[];
  detail: string;
  checkedAt: string;
}
