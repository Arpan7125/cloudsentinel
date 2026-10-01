import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createSessionRoutes(sessionService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const sessions = sessionService.findAll({ status: req.query.status });
      res.json(ApiResponse.success(sessions));
    } catch (err) {
      next(err);
    }
  });

  /**
   * Mean of each trust sub-score across active sessions. Every field is null
   * when there are no sessions — there is no posture to report from zero rows.
   */
  router.get('/posture', (req, res, next) => {
    try {
      res.json(ApiResponse.success(sessionService.getPosture()));
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/revoke', requireRole('Admin', 'Analyst'), (req, res, next) => {
    try {
      const result = sessionService.revoke(req.params.id, req.audit);
      res.json(ApiResponse.success(result));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
