import { Events } from '../eventBus.js';
import { logger } from '../middleware/logger.js';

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
        // Session age decay in computeIdentityScore is what makes this change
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

  evaluateTrust(session) {
    // S = 0.30 * I + 0.25 * D + 0.25 * B + 0.20 * N
    const identity = this.computeIdentityScore(session);
    const device   = this.computeDeviceScore(session);
    const behavior = this.computeBehaviorScore(session);
    const network  = this.computeNetworkScore(session);

    const total = Math.round(0.30 * identity + 0.25 * device + 0.25 * behavior + 0.20 * network);

    return { total, identity, device, behavior, network };
  }

  computeIdentityScore(s) {
    let score = 100;
    
    // MFA Strength
    if (s.mfaMethod === 'FIDO2' || s.mfaMethod === 'TOTP') score += 0; 
    else if (s.mfaMethod === 'SMS') score -= 30;
    else score -= 80;

    // Role privilege penalty
    if (s.role === 'Admin') score -= 10;

    // Age decay
    const sessionAge = (Date.now() - new Date(s.createdAt).getTime()) / 1000;
    const maxAge = 86400; // 24 hours
    const decay = Math.min(100, Math.round((sessionAge / maxAge) * 100));
    score -= decay;

    return Math.max(0, score);
  }

  computeDeviceScore(s) {
    let score = 0;
    if (s.deviceStatus === 'compliant') score += 40;
    if (s.edrActive) score += 30;
    if (s.diskEncrypted) score += 30;
    if (s.osPatch === '1-behind') score -= 10;
    if (s.osPatch === 'outdated') score -= 40;
    return Math.max(0, score);
  }

  computeBehaviorScore(s) {
    // Geo-velocity block: if v > 900 km/h, behavior score drops to 0
    if (s.geoVelocity > 900) return 0;

    let score = 100;
    // Logins outside standard hours (9:00 - 18:00) get penalized
    if (s.loginHour < 9 || s.loginHour > 18) {
      score -= 30;
    }
    return Math.max(0, score);
  }

  computeNetworkScore(s) {
    if (s.ipReputation === 'malicious') return 0;
    
    let score = 40; // baseline public internet
    if (s.networkSegment === 'vpc') score = 100;
    else if (s.networkSegment === 'vpn') score = 80;

    if (s.ipReputation === 'suspicious') score -= 30;
    return Math.max(0, score);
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
