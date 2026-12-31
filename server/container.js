import { initDb } from './db.js';
import { eventBus as defaultBus, Events } from './eventBus.js';
import { ThreatRepository } from './repositories/ThreatRepository.js';
import { SessionRepository } from './repositories/SessionRepository.js';
import { WorkloadRepository } from './repositories/WorkloadRepository.js';
import { PqcRepository } from './repositories/PqcRepository.js';
import { ComplianceRepository } from './repositories/ComplianceRepository.js';
import { PredictionRepository } from './repositories/PredictionRepository.js';
import { PolicyRepository } from './repositories/PolicyRepository.js';
import { AttestationRepository } from './repositories/AttestationRepository.js';
import { AuditRepository } from './repositories/AuditRepository.js';

import { AuditService } from './services/AuditService.js';
import { ThreatService } from './services/ThreatService.js';
import { SessionService } from './services/SessionService.js';
import { WorkloadService } from './services/WorkloadService.js';
import { PqcService } from './services/PqcService.js';
import { ComplianceService } from './services/ComplianceService.js';
import { PredictionService } from './services/PredictionService.js';
import { PolicyService } from './services/PolicyService.js';
import { AttestationService } from './services/AttestationService.js';
import { OverviewService } from './services/OverviewService.js';
import { MfaService } from './services/MfaService.js';
import { AccountService } from './services/AccountService.js';
import { GoogleAuthService } from './services/GoogleAuthService.js';

import { EmailService } from './engines/emailService.js';
import { ZtaEngine } from './engines/ztaEngine.js';
import { PqcEngine } from './engines/pqcEngine.js';
import { AttestationEngine } from './engines/attestationEngine.js';
import { AnomalyEngine } from './engines/anomalyEngine.js';

import { logger } from './middleware/logger.js';

/**
 * Builds the application's services. `db`, `eventBus` and `emailService` can be
 * supplied to get a container isolated from the default one (the public demo
 * builds one per visitor).
 */
export async function createContainer({ db: givenDb, eventBus = defaultBus, emailService: givenEmail, ...config } = {}) {
  // 1. Initialize SQLite Database
  const db = givenDb ?? await initDb();

  // 2. Repositories
  const repos = {
    threats: new ThreatRepository(db),
    sessions: new SessionRepository(db),
    workloads: new WorkloadRepository(db),
    pqc: new PqcRepository(db),
    compliance: new ComplianceRepository(db),
    predictions: new PredictionRepository(db),
    policies: new PolicyRepository(db),
    attestation: new AttestationRepository(db),
    audit: new AuditRepository(db),
  };

  // 3. Leaf Services
  const auditService = new AuditService(repos.audit, eventBus);
  const emailService = givenEmail ?? new EmailService(config);

  // 4. Engines. Constructed before the services that depend on them: several
  //    services delegate to an engine so that a capability's availability is
  //    decided in exactly one place.
  const engines = {
    zta: new ZtaEngine(repos, eventBus),
    pqc: new PqcEngine(repos, eventBus),
    attestation: new AttestationEngine(repos, eventBus),
    anomaly: new AnomalyEngine(repos, eventBus),
  };

  // 5. Domain Services
  const services = {
    threats: new ThreatService(repos.threats, eventBus, auditService),
    sessions: new SessionService(repos.sessions, eventBus, auditService, engines.zta),
    workloads: new WorkloadService(repos.workloads, eventBus, auditService, engines.attestation),
    pqc: new PqcService(repos.pqc, engines.pqc, auditService),
    compliance: new ComplianceService(repos.compliance, auditService),
    predictions: new PredictionService(repos.predictions, engines.anomaly, repos, auditService),
    policies: new PolicyService(repos.policies, repos.sessions, engines.zta, eventBus, auditService),
    attestation: new AttestationService(repos.attestation, eventBus, auditService, engines.attestation),
    overview: new OverviewService(repos, engines.attestation),
    mfa: new MfaService(db, auditService),
    account: new AccountService(db, repos.sessions, auditService),
    google: new GoogleAuthService(db, auditService),
    audit: auditService,
  };

  // 6. Wire Bus Consumers (decoupled engines from WS/Email/Audit)
  wireBusConsumers({ eventBus, emailService, auditService });

  return { db, eventBus, repos, services, engines, emailService, auditService };
}

function wireBusConsumers({ eventBus, emailService, auditService }) {
  logger.info('[Container] Wiring up EventBus subscription linkages...');

  // Hook email alerts
  eventBus.on(Events.THREAT_DETECTED, async ({ threat }) => {
    if (threat.severity === 'critical' || threat.severity === 'high') {
      logger.info(`[EventBus] Critical incident triggered alert dispatch: ${threat.title}`);
      await emailService.sendThreatAlert(threat);
    }
  });

  // A threat detection no longer mutates session trust scores. See the note at
  // the foot of ztaEngine.js: the previous hook applied a flat, undocumented
  // penalty to every session regardless of which workload was affected.

  // Hook Audit Logging to all security mutations
  eventBus.on(Events.SESSION_REVOKED, ({ sessionId, revokedBy }) => {
    auditService.log({
      actor: revokedBy,
      action: 'SESSION_REVOKED',
      targetType: 'session',
      targetId: sessionId,
      meta: { outcome: 'SUCCESS' }
    });
  });

  // THREAT_DETECTED is deliberately not audited here. ThreatService.create()
  // already writes the entry, and it does so with the real request context
  // (actor, client IP, request id). A second listener-side entry duplicated
  // every threat in the trail and had to synthesise an actor from the row.

  eventBus.on(Events.TRUST_SCORE_CHANGE, ({ sessionId, username, oldScore, newScore }) => {
    auditService.log({
      actor: 'system:zta-engine',
      action: 'TRUST_SCORE_CHANGE',
      targetType: 'session',
      targetId: sessionId,
      meta: { username, oldScore, newScore }
    });
  });

  eventBus.on(Events.ATTESTATION_RESULT, ({ workloadId, status, health }) => {
    auditService.log({
      actor: 'system:attestation-engine',
      action: 'ATTESTATION_EVALUATED',
      targetType: 'workload',
      targetId: workloadId,
      meta: { status, health }
    });
  });

  eventBus.on(Events.POLICY_VIOLATION, ({ policyId, policyName, violationCount }) => {
    auditService.log({
      actor: 'system:policy-engine',
      action: 'POLICY_VIOLATION_TRIGGERED',
      targetType: 'policy',
      targetId: policyId,
      meta: { policyName, violations: violationCount }
    });
  });
}
