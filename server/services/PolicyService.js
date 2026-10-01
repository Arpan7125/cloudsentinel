import { randomBytes } from 'crypto';
import { Events } from '../eventBus.js';
import { NotFoundError } from '../middleware/errorHandler.js';

export class PolicyService {
  constructor(policyRepo, sessionRepo, ztaEngine, eventBus, auditService) {
    this.repo = policyRepo;
    this.sessions = sessionRepo;
    this.zta = ztaEngine;
    this.eventBus = eventBus;
    this.audit = auditService;
  }

  findAll() {
    return this.repo.findAll();
  }

  findById(id) {
    const policy = this.repo.findById(id);
    if (!policy) throw new NotFoundError(`Policy ${id} not found`);
    return policy;
  }

  /** Defines a new policy. It records no violations until it is evaluated. */
  create(fields, auditCtx) {
    const policy = this.repo.create({ id: randomBytes(8).toString('hex'), ...fields });
    this.audit.log({
      ...auditCtx,
      action: 'POLICY_CREATED',
      targetType: 'policy',
      targetId: policy.id,
      meta: { name: policy.name, type: policy.type, enforcementMode: policy.enforcementMode },
    });
    return policy;
  }

  /** Persists an enable/disable so the toggle in the UI means something. */
  setStatus(id, status, auditCtx) {
    const policy = this.findById(id);
    this.repo.updateStatus(id, status);

    this.audit.log({
      ...auditCtx,
      action: 'POLICY_STATUS_CHANGED',
      targetType: 'policy',
      targetId: id,
      meta: { policyName: policy.name, from: policy.status, to: status },
    });

    return this.findById(id);
  }

  /**
   * Evaluates a policy against every active session and reports which ones
   * would be denied at a given minimum trust score.
   *
   * This is a real evaluation: trust scores come from the ZTA engine's weighted
   * computation over each session's stored attributes, and the returned counts
   * are the actual number of sessions below the threshold. The previous
   * implementation returned `Math.floor(Math.random() * 5)` violations and
   * wrote that number into the policy's persistent violation counter.
   */
  simulate(policyId, parameters, auditCtx) {
    const policy = this.findById(policyId);
    const minTrustScore = Number(parameters?.minTrustScore ?? 75);
    const sessions = this.sessions.findAll({ status: 'active' });

    const evaluated = sessions.map((session) => {
      const scores = this.zta.evaluateTrust(session);
      return {
        sessionId: session.id,
        username: session.username,
        trustScore: scores.total,
        allowed: scores.total >= minTrustScore,
        subScores: {
          identity: scores.identity,
          device: scores.device,
          behavior: scores.behavior,
          network: scores.network,
        },
      };
    });

    const denied = evaluated.filter((e) => !e.allowed);

    this.repo.updateLastEvaluated(policyId);

    if (denied.length > 0) {
      this.eventBus.emit(Events.POLICY_VIOLATION, {
        policyId,
        policyName: policy.name,
        violationCount: denied.length,
        timestamp: new Date().toISOString(),
      });
    }

    this.audit.log({
      ...auditCtx,
      action: 'POLICY_SIMULATED',
      targetType: 'policy',
      targetId: policyId,
      meta: { minTrustScore, sessionsEvaluated: evaluated.length, sessionsDenied: denied.length },
    });

    return {
      policyId,
      policyName: policy.name,
      minTrustScore,
      sessionsEvaluated: evaluated.length,
      sessionsDenied: denied.length,
      // Named so the caller can verify the count against the rows themselves.
      deniedSessions: denied.map((d) => ({
        sessionId: d.sessionId,
        username: d.username,
        trustScore: d.trustScore,
        subScores: d.subScores,
      })),
      evaluatedAt: new Date().toISOString(),
    };
  }
}
