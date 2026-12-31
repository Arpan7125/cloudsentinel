import { NotFoundError } from '../middleware/errorHandler.js';

export class PredictionService {
  constructor(predictionRepo, anomalyEngine, repos, auditService) {
    this.audit = auditService;
    this.repo = predictionRepo;
    this.engine = anomalyEngine;
    this.repos = repos;
  }

  findRecent(limit) {
    return this.repo.findRecent(limit);
  }

  /** Recorded outcomes only. See PredictionRepository.getOutcomeTally. */
  getOutcomeTally() {
    return this.repo.getOutcomeTally();
  }

  /** Records an analyst's verdict on a finding: did it match what they found? */
  recordOutcome(id, outcome, auditCtx) {
    const finding = this.repo.findById(id);
    if (!finding) throw new NotFoundError(`Finding ${id} not found`);
    this.repo.updateOutcome(id, outcome);
    this.audit.log({
      ...auditCtx,
      action: 'FINDING_REVIEWED',
      targetType: 'finding',
      targetId: id,
      meta: { finding: finding.threatType, from: finding.actualOutcome, to: outcome },
    });
    return this.repo.findById(id);
  }

  /**
   * Current heuristic assessment computed live from active sessions and
   * threats, returned together with its component breakdown and weights so the
   * UI can show exactly how the number was derived.
   */
  getCurrentAssessment() {
    const sessions = this.repos.sessions.findAll({ status: 'active' });
    const threats = this.repos.threats.findAll({ status: 'active', limit: 100 });

    if (sessions.length === 0 && threats.length === 0) {
      return {
        available: false,
        reason: 'No active sessions or threats to score.',
        inputs: { activeSessions: 0, activeThreats: 0 },
      };
    }

    return { available: true, ...this.engine.score({ sessions, threats }) };
  }
}
