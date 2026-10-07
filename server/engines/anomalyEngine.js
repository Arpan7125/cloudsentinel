import { logger } from '../middleware/logger.js';

/**
 * Heuristic anomaly scorer.
 *
 * This is NOT a trained model and must never be described as one. It is a
 * transparent rule-based scorer over telemetry the platform actually holds:
 * live trust sessions and ingested threats. Every component below is a stated
 * rule with a stated weight, so any score it emits can be traced back to the
 * rows that produced it.
 *
 * It scores nothing when there is nothing to score. With an empty database it
 * emits no findings rather than inventing activity.
 */

/** Component weights. Documented here because the UI cites them. */
const WEIGHTS = {
  identity: 0.35,
  network: 0.35,
  data: 0.30,
};

export class AnomalyEngine {
  constructor(repos, eventBus) {
    this.repos = repos;
    this.eventBus = eventBus;
    this.timer = null;
    this.intervalMs = 60000;
  }

  start() {
    logger.info('[Anomaly Engine] Heuristic scorer active (60s tick, no-op while telemetry is empty).');
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  tick() {
    try {
      const sessions = this.repos.sessions.findAll({ status: 'active' });
      const threats = this.repos.threats.findAll({ status: 'active', limit: 100 });

      if (sessions.length === 0 && threats.length === 0) {
        // Nothing has been ingested. Emitting a finding here would be fabrication.
        return;
      }

      const assessment = this.score({ sessions, threats });
      if (!assessment.finding) return;

      const prediction = {
        threatType: assessment.finding.label,
        predictedSeverity: assessment.finding.severity,
        confidence: assessment.score,
        actualOutcome: 'Pending',
        actionTaken: assessment.finding.recommendedAction,
        networkScore: assessment.components.network,
        identityScore: assessment.components.identity,
        dataScore: assessment.components.data,
      };

      // The tick runs every minute. When nothing has changed, the same finding
      // is still open; recording it again would inflate "findings recorded".
      const [latest] = this.repos.predictions.findRecent(1);
      if (isSameOpenFinding(latest, prediction)) return;

      this.repos.predictions.insert(prediction);

      logger.info(
        `[Anomaly Engine] Heuristic finding: ${assessment.finding.label} `
        + `(score ${assessment.score}, severity ${assessment.finding.severity})`
      );
    } catch (err) {
      logger.error('[Anomaly Engine] Error during heuristic scoring tick:', err);
    }
  }

  /**
   * Computes a 0-100 anomaly score from real rows.
   *
   * identity — share of active sessions failing identity hygiene (MFA skipped
   *            or absent, non-compliant device, EDR off, outdated OS patch).
   * network  — share of active sessions on untrusted network paths (public
   *            internet segment, suspicious or malicious IP reputation).
   * data     — pressure from currently active threats, weighted by severity.
   *
   * Returns the components alongside the score so the UI can show the
   * derivation rather than a bare number.
   */
  score({ sessions, threats }) {
    const identity = this._identityRisk(sessions);
    const network = this._networkRisk(sessions);
    const data = this._dataRisk(threats);

    const raw = WEIGHTS.identity * identity + WEIGHTS.network * network + WEIGHTS.data * data;
    const scoreValue = Math.round(raw * 10) / 10;

    return {
      score: scoreValue,
      components: {
        identity: Math.round(identity * 10) / 10,
        network: Math.round(network * 10) / 10,
        data: Math.round(data * 10) / 10,
      },
      weights: WEIGHTS,
      inputs: { activeSessions: sessions.length, activeThreats: threats.length },
      finding: this._classify(scoreValue, { identity, network, data }),
    };
  }

  _identityRisk(sessions) {
    if (sessions.length === 0) return 0;
    let flagged = 0;
    for (const s of sessions) {
      const weakMfa = s.mfaStatus === 'skipped' || s.mfaStatus === 'none' || s.mfaMethod === 'none';
      const weakDevice = s.deviceStatus === 'non-compliant' || !s.edrActive || s.osPatch === 'outdated';
      if (weakMfa || weakDevice) flagged++;
    }
    return (flagged / sessions.length) * 100;
  }

  _networkRisk(sessions) {
    if (sessions.length === 0) return 0;
    let flagged = 0;
    for (const s of sessions) {
      const untrustedSegment = s.networkSegment !== 'vpc' && s.networkSegment !== 'vpn';
      const badReputation = s.ipReputation === 'suspicious' || s.ipReputation === 'malicious';
      // Physically impossible travel between two logins.
      const impossibleTravel = Number(s.geoVelocity) > 900;
      if (untrustedSegment || badReputation || impossibleTravel) flagged++;
    }
    return (flagged / sessions.length) * 100;
  }

  _dataRisk(threats) {
    if (threats.length === 0) return 0;
    const severityWeight = { critical: 100, high: 70, medium: 40, low: 15, info: 5 };
    const total = threats.reduce((acc, t) => acc + (severityWeight[t.severity] ?? 0), 0);
    // Average severity weight across active threats, capped at 100.
    return Math.min(100, total / threats.length);
  }

  /**
   * Turns a score into a finding, or returns null below the reporting
   * threshold. The label names the dominant component so the finding says what
   * actually drove it.
   */
  _classify(score, components) {
    if (score < 40) return null;

    const dominant = Object.entries(components).sort((a, b) => b[1] - a[1])[0][0];
    const labels = {
      identity: 'Identity hygiene degradation across active sessions',
      network: 'Untrusted network exposure across active sessions',
      data: 'Elevated active threat pressure',
    };

    const severity = score >= 75 ? 'High' : score >= 55 ? 'Medium' : 'Low';
    const recommendedAction = score >= 75 ? 'REVOKE_SESSION' : score >= 55 ? 'MFA_CHALLENGE' : 'MONITOR';

    return { label: labels[dominant], dominantComponent: dominant, severity, recommendedAction };
  }
}

/**
 * True when the most recent recorded finding is still awaiting review and has
 * the same type, severity, score and component scores as the new one.
 */
export function isSameOpenFinding(latest, prediction) {
  return Boolean(latest)
    && latest.actualOutcome === 'Pending'
    && latest.threatType === prediction.threatType
    && latest.predictedSeverity === prediction.predictedSeverity
    && latest.confidence === prediction.confidence
    && latest.scores.network === prediction.networkScore
    && latest.scores.identity === prediction.identityScore
    && latest.scores.data === prediction.dataScore;
}
