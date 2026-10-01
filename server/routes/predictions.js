import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { requireAuth } from '../middleware/auth.js';

export function createPredictionRoutes(predictionService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const limit = parseInt(req.query.limit || '50');
      const predictions = predictionService.findRecent(limit);
      res.json(ApiResponse.success(predictions));
    } catch (err) {
      next(err);
    }
  });

  /** Tallies of findings whose outcome has been reviewed. Not a model metric. */
  router.get('/outcomes', (req, res, next) => {
    try {
      res.json(ApiResponse.success(predictionService.getOutcomeTally()));
    } catch (err) {
      next(err);
    }
  });

  /** Live heuristic assessment with its component breakdown and weights. */
  router.get('/assessment', (req, res, next) => {
    try {
      res.json(ApiResponse.success(predictionService.getCurrentAssessment()));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
