import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { requireAuth } from '../middleware/auth.js';

export function createThreatRoutes(threatService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const threats = threatService.findAll({
        severity: req.query.severity,
        status: req.query.status
      });
      res.json(ApiResponse.success(threats));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const threat = threatService.findById(req.params.id);
      res.json(ApiResponse.success(threat));
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/resolve', (req, res, next) => {
    try {
      const threat = threatService.updateStatus(req.params.id, 'resolved', req.audit);
      res.json(ApiResponse.success(threat));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
