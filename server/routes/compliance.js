import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const controlStatus = z.enum(['compliant', 'non-compliant', 'partial', 'not-applicable']);

const controlCreateSchema = z.object({
  framework: z.enum(['soc2', 'iso27001', 'pci-dss', 'hipaa']),
  controlId: z.string().trim().min(1).max(40),
  controlName: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(80),
  status: controlStatus,
  score: z.number().min(0),
  maxScore: z.number().positive().default(100),
  evidence: z.string().max(2000).optional(),
  remediationDue: z.string().date().optional(),
}).refine((c) => c.score <= c.maxScore, { message: 'score cannot exceed maxScore', path: ['score'] });

const controlUpdateSchema = z.object({
  status: controlStatus,
  score: z.number().min(0),
  evidence: z.string().max(2000).default(''),
});

export function createComplianceRoutes(complianceService) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res, next) => {
    try {
      const controls = complianceService.findControls({ framework: req.query.framework });
      res.json(ApiResponse.success(controls));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('Admin', 'Analyst'), validate(controlCreateSchema), (req, res, next) => {
    try {
      res.status(201).json(ApiResponse.success(complianceService.createControl(req.body, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireRole('Admin', 'Analyst'), validate(controlUpdateSchema), (req, res, next) => {
    try {
      res.json(ApiResponse.success(complianceService.updateControl(req.params.id, req.body, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/summaries', (req, res, next) => {
    try {
      const summaries = complianceService.findSummaries();
      res.json(ApiResponse.success(summaries));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
