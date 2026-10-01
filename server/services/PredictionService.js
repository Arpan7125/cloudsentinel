export class PredictionService {
  constructor(predictionRepo, anomalyEngine, repos) {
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
