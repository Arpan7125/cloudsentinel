import { Events } from '../eventBus.js';
import { logger } from '../middleware/logger.js';
import { trustScore } from '../lib/trustScore.js';

export class ZtaEngine {
  constructor(repos, eventBus) {
    this.repos = repos;
    this.eventBus = eventBus;
    this.timer = null;
  }

  start() {
    logger.info('[ZTA Engine] Continuous Zero-Trust evaluation started (30s tick).');
    this.timer = setInterval(() => this.tick(), 30000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  tick() {
    logger.debug('[ZTA Engine] Re-evaluating trust profiles...');
    try {
      this.repos.sessions.expireStale();
      const activeSessions = this.repos.sessions.findAll({ status: 'active' });
      for (const s of activeSessions) {
        const oldScore = s.trustScore;

        // Scores are re-derived from the session's stored attributes only.
        // Session age decay in identityScore is what makes this change
        // over time; nothing here perturbs the inputs.
        const scores = this.evaluateTrust(s);
        if (Math.abs(scores.total - oldScore) > 2) {
          this.repos.sessions.updateTrustScore(s.id, scores);
          
          this.eventBus.emit(Events.TRUST_SCORE_CHANGE, {
            sessionId: s.id,
            username: s.username,
            oldScore,
            newScore: scores.total,
            timestamp: new Date().toISOString()
          });
        }
      }
    } catch (err) {
      logger.error('[ZTA Engine] Error in trust re-evaluation tick:', err);
    }
  }

  /** S = 0.30 * I + 0.25 * D + 0.25 * B + 0.20 * N, computed in lib/trustScore.js. */
  evaluateTrust(session) {
    return trustScore(session);
  }
}

/*
 * Removed: penalizeSessions(workloadId).
 *
 * It took a workload id, ignored it, and subtracted a hardcoded 40 from the
 * behaviour sub-score of *every* active session on *any* threat — a penalty its
 * own comment described as "Arbitrary" — then wrote the result to the database.
 *
 * That made the stored trust score stop matching the formula this engine
 * documents and the UI displays. It also got worse after ingestion became real:
 * GuardDuty and Pub/Sub findings do not carry a target workload, so the
 * argument was always null and every session was penalised on every event.
 *
 * A "your workload is compromised" signal is defensible in the behaviour
 * component, but only if it actually matches the session to the affected
 * workload and is stated as part of the model. Until sessions record which
 * workload they are accessing, there is nothing to match on, so the score stays
 * exactly what evaluateTrust computes.
 */
