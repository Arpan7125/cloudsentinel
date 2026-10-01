import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { requireAuth } from '../middleware/auth.js';

export function createAttestationRoutes(attestationService) {
  const router = Router();
  router.use(requireAuth);

  /**
   * Availability of the attestation integration. The dashboard reads this
   * first: when `configured` is false it renders a "not connected" state
   * instead of a posture score.
   */
  router.get('/status', (req, res, next) => {
    try {
      res.json(ApiResponse.success(attestationService.getStatus()));
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', (req, res, next) => {
    try {
      const summary = attestationService.getSummary();
      res.json(ApiResponse.success(summary));
    } catch (err) {
      next(err);
    }
  });

  router.get('/records', (req, res, next) => {
    try {
      const records = attestationService.getRecords();
      res.json(ApiResponse.success(records));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
