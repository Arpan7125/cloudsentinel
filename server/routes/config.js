import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate, emailConfigSchema } from '../middleware/validate.js';

export function createConfigRoutes(emailService) {
  const router = Router();
  router.use(requireAuth);

  /** The current alert recipient, so the dashboard can show what is saved. */
  router.get('/', (req, res, next) => {
    try {
      res.json(ApiResponse.success({ email: emailService.getAdminEmail() || null }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('Admin'), validate(emailConfigSchema), (req, res, next) => {
    try {
      const { email } = req.body;
      emailService.setAdminEmail(email);

      res.json(ApiResponse.success({
        message: 'Admin email sync successful',
        email: emailService.getAdminEmail()
      }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
