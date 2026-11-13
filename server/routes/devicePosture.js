import { Router } from 'express';
import { z } from 'zod';
import { createHash, timingSafeEqual } from 'crypto';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { getIntegrationStatus } from '../config/integrations.js';
import { logger } from '../middleware/logger.js';
import { requireAuth } from '../middleware/auth.js';

/**
 * Device posture reports from an endpoint agent.
 *
 * The agent (scripts/device-posture-agent.mjs) runs on the signed-in device,
 * reads the operating system's own security status, and posts it here with the
 * shared DEVICE_POSTURE_SECRET. Values the agent could not determine are sent
 * as null and treated as not verified.
 */
const postureReport = z.object({
  username: z.string().min(1).max(120),
  source: z.string().min(1).max(60),
  hostname: z.string().max(255).optional(),
  edrActive: z.boolean(),
  diskEncrypted: z.boolean().nullable(),
  osPatch: z.enum(['current', '1-behind', 'outdated', 'unknown']),
  // The raw readings behind the booleans, kept in the audit record.
  details: z.record(z.string(), z.unknown()).optional(),
});

function tokenMatches(provided, expected) {
  if (!provided || !expected) return false;
  // Hash both so the comparison is constant-time regardless of length.
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export function createDevicePostureRoutes(sessionService) {
  const router = Router();

  // Signed-in users only: it says which integrations are set up.
  router.get('/status', requireAuth, (req, res) => {
    const { devicePosture } = getIntegrationStatus();
    res.json(ApiResponse.success({
      configured: devicePosture.configured,
      requires: devicePosture.requires,
      detail: devicePosture.detail,
    }));
  });

  router.post('/', (req, res, next) => {
    try {
      const { devicePosture } = getIntegrationStatus();
      if (!devicePosture.configured) {
        return res.status(503).json(ApiResponse.error(
          'Device posture reporting is not configured. Set DEVICE_POSTURE_SECRET to enable it.',
          'ERR_INTEGRATION_NOT_CONFIGURED',
          503
        ));
      }

      if (!tokenMatches(req.get('X-CloudSentinel-Token'), process.env.DEVICE_POSTURE_SECRET)) {
        logger.warn(`[DevicePosture] Rejected report with missing or invalid token from ${req.ip}`);
        return res.status(401).json(ApiResponse.error('Missing or invalid X-CloudSentinel-Token.', 'ERR_UNAUTHORIZED', 401));
      }

      const parsed = postureReport.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json(ApiResponse.error('Invalid posture report', 'ERR_VALIDATION', 400, parsed.error.issues));
      }

      const updated = sessionService.applyDevicePosture(parsed.data, req.ip, {
        actor: `agent:${parsed.data.source}`,
        ipAddress: req.ip,
        requestId: req.id,
      });

      if (updated.length === 0) {
        return res.status(404).json(ApiResponse.error(
          `No active session for "${parsed.data.username}" from this device. Sign in on this machine first.`,
          'ERR_NO_SESSION',
          404
        ));
      }

      res.json(ApiResponse.success({
        sessionsUpdated: updated.length,
        sessions: updated.map((s) => ({
          sessionId: s.id,
          deviceStatus: s.deviceStatus,
          trustScore: s.trustScore,
          subScores: s.subScores,
        })),
      }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
