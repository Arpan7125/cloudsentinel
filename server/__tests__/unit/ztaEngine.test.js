import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ZtaEngine } from '../../engines/ztaEngine.js';

describe('ZtaEngine', () => {
  let mockRepos;
  let mockEventBus;
  let ztaEngine;

  beforeEach(() => {
    mockRepos = {
      sessions: {
        findAll: vi.fn(),
        updateTrustScore: vi.fn(),
        revoke: vi.fn(),
        expireStale: vi.fn(),
      }
    };
    mockEventBus = {
      emit: vi.fn()
    };
    ztaEngine = new ZtaEngine(mockRepos, mockEventBus);
  });

  describe('evaluateTrust', () => {
    it('should compute high trust score for clean compliant profiles', () => {
      const session = {
        mfaMethod: 'FIDO2',
        role: 'Viewer',
        createdAt: new Date().toISOString(),
        deviceStatus: 'compliant',
        edrActive: 1,
        diskEncrypted: 1,
        osPatch: 'current',
        geoVelocity: 0,
        loginHour: 10,
        networkSegment: 'vpc',
        ipReputation: 'clean'
      };

      const result = ztaEngine.evaluateTrust(session);
      expect(result.total).toBe(100);
      expect(result.identity).toBe(100);
      expect(result.device).toBe(100);
      expect(result.behavior).toBe(100);
      expect(result.network).toBe(100);
    });

    it('should penalize for no MFA and outdated devices', () => {
      const session = {
        mfaMethod: 'none',
        role: 'Viewer',
        createdAt: new Date().toISOString(),
        deviceStatus: 'non-compliant',
        edrActive: 0,
        diskEncrypted: 0,
        osPatch: 'outdated',
        geoVelocity: 0,
        loginHour: 10,
        networkSegment: 'internet',
        ipReputation: 'clean'
      };

      const result = ztaEngine.evaluateTrust(session);
      // Identity: none MFA = 20
      // Device: non-compliant, no edr, no disk, outdated = 0
      // Behavior: normal = 100
      // Network: internet public = 40
      // Score = 0.3*20 + 0.25*0 + 0.25*100 + 0.2*40 = 6 + 0 + 25 + 8 = 39
      expect(result.total).toBe(39);
    });

    it('should reduce behavior score to 0 on geo-velocity anomalies', () => {
      const session = {
        mfaMethod: 'FIDO2',
        role: 'Viewer',
        createdAt: new Date().toISOString(),
        deviceStatus: 'compliant',
        edrActive: 1,
        diskEncrypted: 1,
        osPatch: 'current',
        geoVelocity: 950, // > 900
        loginHour: 10,
        networkSegment: 'vpc',
        ipReputation: 'clean'
      };

      const result = ztaEngine.evaluateTrust(session);
      expect(result.behavior).toBe(0);
      expect(result.total).toBe(75); // 0.3*100 + 0.25*100 + 0.25*0 + 0.2*100 = 30 + 25 + 0 + 20 = 75
    });
  });
});
