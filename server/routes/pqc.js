import { Router } from 'express';
import { z } from 'zod';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { heavyLimiter } from '../middleware/rateLimit.js';

const handshakeSchema = z.object({
  message: z.string().min(1).max(4096).optional(),
});

const serviceCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  // Target algorithm, e.g. "ML-KEM-768".
  shortName: z.string().trim().min(1).max(60),
  type: z.enum(['kem', 'signature', 'hash']),
  nistStatus: z.enum(['standardized', 'selected', 'candidate', 'alternate']),
  deploymentStatus: z.enum(['deployed', 'testing', 'planned', 'deprecated']).default('planned'),
  migrationProgress: z.number().min(0).max(100).default(0),
  affectedSystems: z.number().int().min(0).default(0),
  keySize: z.string().trim().min(1).max(60),
  securityLevel: z.number().int().min(1).max(5),
  // Inputs to the harvest-now-decrypt-later risk ratio; all operator-entered.
  dataSensitivity: z.number().min(1).max(10).default(5),
  retentionYears: z.number().min(0).max(100).default(5),
  quantumTimeline: z.number().min(1).max(50).default(10),
  description: z.string().max(500).optional(),
});

const serviceUpdateSchema = z.object({
  migrationProgress: z.number().min(0).max(100),
  deploymentStatus: z.enum(['deployed', 'testing', 'planned', 'deprecated']),
});

export function createPqcRoutes(pqcService) {
  const router = Router();
  router.use(requireAuth);

  /** Algorithms this build can execute, with their NIST standard references. */
  router.get('/algorithms', (req, res, next) => {
    try {
      res.json(ApiResponse.success(pqcService.getAlgorithms()));
    } catch (err) {
      next(err);
    }
  });

  /** Operator-registered services being tracked for migration. Empty by default. */
  router.get('/inventory', (req, res, next) => {
    try {
      res.json(ApiResponse.success(pqcService.getInventory()));
    } catch (err) {
      next(err);
    }
  });

  router.post('/inventory', requireRole('Admin', 'Analyst'), validate(serviceCreateSchema), (req, res, next) => {
    try {
      res.status(201).json(ApiResponse.success(pqcService.registerService(req.body, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/inventory/:id', requireRole('Admin', 'Analyst'), validate(serviceUpdateSchema), (req, res, next) => {
    try {
      res.json(ApiResponse.success(pqcService.updateService(req.params.id, req.body, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/migration', (req, res, next) => {
    try {
      res.json(ApiResponse.success(pqcService.getMigrationTasks()));
    } catch (err) {
      next(err);
    }
  });

  /**
   * Executes real ML-KEM-768 encapsulation and ML-DSA-65 sign/verify,
   * returning measured sizes, timings, and verification outcomes.
   */
  // Analysts and admins only, and rate limited: each run is real key
  // generation, encapsulation and signing, and is written to the audit log.
  router.post('/handshake', requireRole('Admin', 'Analyst'), heavyLimiter, validate(handshakeSchema), (req, res, next) => {
    try {
      const result = pqcService.runHandshake(req.body.message, req.audit);
      res.json(ApiResponse.success(result));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
