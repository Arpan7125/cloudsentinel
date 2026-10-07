import { describe, it, expect } from 'vitest';
import { AnomalyEngine, isSameOpenFinding } from '../../engines/anomalyEngine.js';

const engine = new AnomalyEngine({}, { emit: () => {} });

const cleanSession = {
  mfaStatus: 'verified',
  mfaMethod: 'FIDO2',
  deviceStatus: 'compliant',
  edrActive: true,
  osPatch: 'current',
  networkSegment: 'vpc',
  ipReputation: 'clean',
  geoVelocity: 0,
};

describe('AnomalyEngine (heuristic scorer)', () => {
  describe('with no telemetry', () => {
    it('scores zero rather than inventing a reading', () => {
      const result = engine.score({ sessions: [], threats: [] });
      expect(result.score).toBe(0);
      expect(result.components).toEqual({ identity: 0, network: 0, data: 0 });
    });

    it('raises no finding', () => {
      expect(engine.score({ sessions: [], threats: [] }).finding).toBeNull();
    });
  });

  describe('identity component', () => {
    it('is zero when every session has strong MFA and a compliant device', () => {
      const result = engine.score({ sessions: [cleanSession, cleanSession], threats: [] });
      expect(result.components.identity).toBe(0);
    });

    it('reflects the proportion of sessions failing identity hygiene', () => {
      const weak = { ...cleanSession, mfaStatus: 'skipped' };
      const result = engine.score({ sessions: [cleanSession, weak], threats: [] });
      expect(result.components.identity).toBe(50);
    });

    it('flags a session with EDR disabled', () => {
      const result = engine.score({ sessions: [{ ...cleanSession, edrActive: false }], threats: [] });
      expect(result.components.identity).toBe(100);
    });
  });

  describe('network component', () => {
    it('flags sessions outside a trusted segment', () => {
      const result = engine.score({ sessions: [{ ...cleanSession, networkSegment: 'internet' }], threats: [] });
      expect(result.components.network).toBe(100);
    });

    it('flags physically impossible travel', () => {
      const result = engine.score({ sessions: [{ ...cleanSession, geoVelocity: 1200 }], threats: [] });
      expect(result.components.network).toBe(100);
    });

    it('does not flag a VPN session with a clean IP', () => {
      const result = engine.score({ sessions: [{ ...cleanSession, networkSegment: 'vpn' }], threats: [] });
      expect(result.components.network).toBe(0);
    });
  });

  describe('data component', () => {
    it('weights active threats by severity', () => {
      const result = engine.score({ sessions: [], threats: [{ severity: 'critical' }] });
      expect(result.components.data).toBe(100);
    });

    it('averages across threats rather than summing without bound', () => {
      const result = engine.score({
        sessions: [],
        threats: [{ severity: 'critical' }, { severity: 'low' }],
      });
      expect(result.components.data).toBe(57.5);
    });
  });

  describe('score composition', () => {
    it('applies the documented weights', () => {
      const result = engine.score({
        sessions: [{ ...cleanSession, mfaStatus: 'none', networkSegment: 'internet' }],
        threats: [{ severity: 'critical' }],
      });
      // 0.35*100 + 0.35*100 + 0.30*100
      expect(result.score).toBe(100);
      expect(result.weights).toEqual({ identity: 0.35, network: 0.35, data: 0.3 });
    });

    it('stays below the reporting threshold for a healthy environment', () => {
      const result = engine.score({ sessions: [cleanSession], threats: [{ severity: 'low' }] });
      expect(result.finding).toBeNull();
    });

    it('names the component that drove the finding', () => {
      // network 100, data 40, identity 0 -> 0.35*100 + 0.30*40 = 47, over the
      // reporting threshold, with network clearly dominant.
      const result = engine.score({
        sessions: [{ ...cleanSession, networkSegment: 'internet', ipReputation: 'malicious' }],
        threats: [{ severity: 'medium' }],
      });
      expect(result.score).toBe(47);
      expect(result.finding.dominantComponent).toBe('network');
    });

    it('raises no finding when a single flagged component cannot reach the threshold', () => {
      // Network alone contributes at most 35, which is below the threshold by
      // design — one weak signal should not produce a security finding.
      const result = engine.score({
        sessions: [{ ...cleanSession, networkSegment: 'internet' }],
        threats: [],
      });
      expect(result.score).toBe(35);
      expect(result.finding).toBeNull();
    });

    it('reports the inputs it scored so the number can be traced back', () => {
      const result = engine.score({ sessions: [cleanSession], threats: [{ severity: 'high' }] });
      expect(result.inputs).toEqual({ activeSessions: 1, activeThreats: 1 });
    });
  });
});

describe('AnomalyEngine tick', () => {
  // Weak identity on every session produces a stable, reportable finding.
  const weakSession = { ...cleanSession, mfaStatus: 'none', deviceStatus: 'non-compliant' };

  function engineWith(stored) {
    const repos = {
      sessions: { findAll: () => [weakSession] },
      threats: { findAll: () => [{ severity: 'high', riskScore: 80 }] },
      predictions: {
        findRecent: (n) => stored.slice(-n).reverse(),
        insert: (p) => stored.push({
          threatType: p.threatType,
          predictedSeverity: p.predictedSeverity,
          confidence: p.confidence,
          actualOutcome: p.actualOutcome,
          scores: { network: p.networkScore, identity: p.identityScore, data: p.dataScore },
        }),
      },
    };
    return new AnomalyEngine(repos, { emit: () => {} });
  }

  it('does not re-record an identical finding that is still pending', () => {
    const stored = [];
    const e = engineWith(stored);
    e.tick();
    e.tick();
    e.tick();
    expect(stored).toHaveLength(1);
  });

  it('records it again once the earlier one has been reviewed', () => {
    const stored = [];
    const e = engineWith(stored);
    e.tick();
    stored[0].actualOutcome = 'Confirmed';
    e.tick();
    expect(stored).toHaveLength(2);
  });

  it('treats a change in score as a new finding', () => {
    const latest = { threatType: 'x', predictedSeverity: 'Low', confidence: 50, actualOutcome: 'Pending', scores: { network: 0, identity: 100, data: 50 } };
    const same = { threatType: 'x', predictedSeverity: 'Low', confidence: 50, networkScore: 0, identityScore: 100, dataScore: 50 };
    expect(isSameOpenFinding(latest, same)).toBe(true);
    expect(isSameOpenFinding(latest, { ...same, confidence: 51 })).toBe(false);
    expect(isSameOpenFinding(undefined, same)).toBe(false);
  });
});
