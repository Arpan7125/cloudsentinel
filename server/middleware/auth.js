import jwt from 'jsonwebtoken';
import { ApiResponse } from './responseEnvelope.js';

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-only-insecure-secret-change-me';

export class AuthError extends Error {
  constructor(message) { super(message); this.name = 'AuthError'; }
}

export function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '15m', issuer: 'cloudsentinel' });
}

export function signRefreshToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d', issuer: 'cloudsentinel' });
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET, { issuer: 'cloudsentinel' });
}

/**
 * Decides whether the login session a token belongs to is still live. Set once
 * at startup (see app.js) so a revoked or expired session stops working
 * immediately instead of at the token's own expiry.
 */
let sessionValidator = () => true;
export function setSessionValidator(fn) {
  sessionValidator = fn;
}
export function isSessionActive(sessionId) {
  return sessionValidator(sessionId);
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json(ApiResponse.error(
      'Access token missing or expired', 'ERR_UNAUTHORIZED', 401
    ));
  }
  try {
    const token = header.slice(7);
    req.user = verifyToken(token);
  } catch {
    return res.status(401).json(ApiResponse.error(
      'Invalid or expired token', 'ERR_UNAUTHORIZED', 401
    ));
  }
  if (!isSessionActive(req.user.sid)) {
    return res.status(401).json(ApiResponse.error(
      'Session has been revoked or has expired', 'ERR_UNAUTHORIZED', 401
    ));
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json(ApiResponse.error(
        'Insufficient privileges', 'ERR_FORBIDDEN', 403
      ));
    }
    next();
  };
}
