import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const workloadCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(['enclave', 'vm', 'container']),
  provider: z.enum(['aws', 'gcp', 'azure', 'intel-sgx']),
  // Expected measurement (e.g. MRENCLAVE / launch digest), if the operator has it.
  goldenHash: z.string().trim().regex(/^[0-9a-fA-F]{32,128}$/, 'Must be a hex digest').optional(),
});

export function createWorkloadRoutes(workloadService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const workloads = workloadService.findAll();
      res.json(ApiResponse.success(workloads));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('Admin', 'Analyst'), validate(workloadCreateSchema), (req, res, next) => {
    try {
      res.status(201).json(ApiResponse.success(workloadService.register(req.body, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  /** Whether remote attestation is available at all, and what it would need. */
  router.get('/attestation-status', (req, res, next) => {
    try {
      res.json(ApiResponse.success(workloadService.getAttestationStatus()));
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/refresh', async (req, res, next) => {
    try {
      const result = await workloadService.refreshAttestation(req.params.id, req.audit);
      res.json(ApiResponse.success(result));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
