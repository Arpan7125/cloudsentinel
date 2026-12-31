import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { queryInt } from '../lib/queryInt.js';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const outcomeSchema = z.object({ outcome: z.enum(['Matched', 'Mismatched', 'Pending']) });

export function createPredictionRoutes(predictionService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const limit = queryInt(req.query.limit, { fallback: 50, max: 500 });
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

  /** An analyst's review of one finding. "Pending" undoes a review. */
  router.post('/:id/outcome', requireRole('Admin', 'Analyst'), validate(outcomeSchema), (req, res, next) => {
    try {
      res.json(ApiResponse.success(predictionService.recordOutcome(req.params.id, req.body.outcome, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
