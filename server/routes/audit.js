import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { queryInt } from '../lib/queryInt.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createAuditRoutes(auditService) {
  const router = Router();
  router.use(requireAuth);
  router.use(requireRole('Admin', 'Analyst'));

  router.get('/', (req, res, next) => {
    try {
      const filters = {
        actor: req.query.actor,
        action: req.query.action,
        limit: queryInt(req.query.limit, { fallback: 100, max: 500 })
      };
      const result = auditService.findAll(filters);
      res.json(ApiResponse.success(result));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
