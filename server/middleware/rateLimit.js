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

/** Strict limiter for login endpoint: 10 req/min per IP (brute-force protection) */
export const loginLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler,
});
