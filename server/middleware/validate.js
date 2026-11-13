import { z } from 'zod';
import { ApiResponse } from './responseEnvelope.js';

/**
 * Returns an Express middleware that validates req.body against a Zod schema.
 * On failure returns a structured 400 with field-level issues.
 */
export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const issues = result.error.issues.map(i => ({
        path: i.path,
        message: i.message,
      }));
      return res.status(400).json(
        ApiResponse.error('Validation failed', 'ERR_VALIDATION', 400, issues)
      );
    }
    req.body = result.data; // replace with parsed/coerced data
    next();
  };
}

// Common schemas
export const loginSchema = z.object({
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
  // Six-digit TOTP code; required only for accounts with MFA enabled.
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits').optional(),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string()
    .min(12, 'Use at least 12 characters')
    .max(128, 'Use at most 128 characters'),
}).refine((b) => b.newPassword !== b.currentPassword, {
  message: 'The new password must be different from the current one',
  path: ['newPassword'],
});

export const mfaCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
});

export const googleStartSchema = z.object({
  mode: z.enum(['login', 'link']),
});

export const googleCompleteSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits').optional(),
});

export const emailConfigSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export const policySimulateSchema = z.object({
  policyId: z.string().min(1),
  parameters: z.object({
    // Trust scores run 0–100; anything else (NaN, negatives) would make every
    // session pass or fail regardless of its score.
    minTrustScore: z.number().min(0).max(100).optional(),
  }).optional().default({}),
});
