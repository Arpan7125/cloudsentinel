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
/** A six-digit TOTP code, or a recovery code such as "K7QM2-XR4TD" (case and dash optional). */
const secondFactorCode = z.string().trim().regex(
  /^(\d{6}|[A-Za-z0-9]{5}[\s-]?[A-Za-z0-9]{5})$/,
  'Enter the 6-digit code from your authenticator app, or a recovery code'
);

export const loginSchema = z.object({
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
  // Six-digit TOTP code or a recovery code; required only for accounts with MFA enabled.
  code: secondFactorCode.optional(),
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

/** Turning MFA off or replacing recovery codes: a current code or a recovery code. */
export const mfaSecondFactorSchema = z.object({
  code: secondFactorCode,
});

export const googleStartSchema = z.object({
  mode: z.enum(['login', 'link']),
});

export const googleCompleteSchema = z.object({
  code: secondFactorCode.optional(),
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
