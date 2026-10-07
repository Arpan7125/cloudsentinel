import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { z } from 'zod';
import { validate, policySimulateSchema } from '../middleware/validate.js';

const policyStatusSchema = z.object({
  status: z.enum(['enabled', 'disabled', 'pending']),
});

const policyCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500),
  type: z.enum(['network', 'identity', 'device', 'data', 'workload']),
  enforcementMode: z.enum(['enforce', 'monitor']).default('enforce'),
  status: z.enum(['enabled', 'disabled']).default('enabled'),
  ruleCount: z.number().int().min(0).max(1000).default(0),
  regoPolicy: z.string().max(20000).optional(),
});

export function createPolicyRoutes(policyService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const policies = policyService.findAll();
      res.json(ApiResponse.success(policies));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('Admin', 'Analyst'), validate(policyCreateSchema), (req, res, next) => {
    try {
      res.status(201).json(ApiResponse.success(policyService.create(req.body, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  /** Persists an enable/disable so the dashboard toggle changes real state. */
  router.patch('/:id/status', requireRole('Admin', 'Analyst'), validate(policyStatusSchema), (req, res, next) => {
    try {
      const updated = policyService.setStatus(req.params.id, req.body.status, req.audit);
      res.json(ApiResponse.success(updated));
    } catch (err) {
      next(err);
    }
  });

  router.post('/simulate', validate(policySimulateSchema), (req, res, next) => {
    try {
      const { policyId, parameters } = req.body;
      const result = policyService.simulate(policyId, parameters, req.audit);
      res.json(ApiResponse.success(result));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
