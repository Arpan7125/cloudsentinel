import rateLimit from 'express-rate-limit';
import { ApiResponse } from './responseEnvelope.js';

const rateLimitHandler = (req, res) => {
  res.status(429).json(
    ApiResponse.error('Too many requests — please slow down', 'ERR_RATE_LIMITED', 429)
  );
};

/** General API rate limit: 100 req/min per IP */
export const generalLimiter = rateLimit({
  windowMs: 60_000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
});

/**
 * Strict limiter for sign-in and second-factor checks: 10 req/min per IP
 * (brute-force protection). LOGIN_RATE_LIMIT overrides the number; the test
 * suite raises it so a test can sign in more than ten times.
 */
export const loginLimiter = rateLimit({
  windowMs: 60_000,
  max: () => Number(process.env.LOGIN_RATE_LIMIT) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
});
