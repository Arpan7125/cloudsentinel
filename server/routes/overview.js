import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { queryInt } from '../lib/queryInt.js';
import { requireAuth } from '../middleware/auth.js';

export function createOverviewRoutes(overviewService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/stats', (req, res, next) => {
    try {
      const stats = overviewService.getStats();
      res.json(ApiResponse.success(stats));
    } catch (err) {
      next(err);
    }
  });

  router.get('/timeline', (req, res, next) => {
    try {
      const days = queryInt(req.query.days, { fallback: 7, max: 90 });
      const timeline = overviewService.getTimeline(days);
      res.json(ApiResponse.success(timeline));
    } catch (err) {
      next(err);
    }
  });

  router.get('/activity', (req, res, next) => {
    try {
      const events = overviewService.getActivityEvents();
      res.json(ApiResponse.success(events));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
