import jwt from 'jsonwebtoken';
import { ApiResponse } from './responseEnvelope.js';

/**
 * Secrets are read when a token is signed or checked, not at import time.
 * server.js loads .env after its imports have been evaluated, so a module-level
 * read here used to see an empty JWT_SECRET and silently fall back to a
 * hard-coded string that anyone could use to forge tokens. There is no
 * fallback now: without JWT_SECRET, signing and verification both fail.
 */
export function accessSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return secret;
}

let warnedRefreshFallback = false;
function refreshSecret() {
  if (process.env.JWT_REFRESH_SECRET) return process.env.JWT_REFRESH_SECRET;
  if (!warnedRefreshFallback) {
    warnedRefreshFallback = true;
    console.warn('[Auth] JWT_REFRESH_SECRET is not set; refresh tokens are signed with JWT_SECRET. '
      + 'They still cannot be used as access tokens (the token type is checked), but set a separate secret.');
  }
  return accessSecret();
}

// Distinguishes the two token kinds. An access token is only accepted where
// typ is "access"; a refresh token only at /auth/refresh and /auth/logout.
const ACCESS = 'access';
const REFRESH = 'refresh';

export class AuthError extends Error {
  constructor(message) { super(message); this.name = 'AuthError'; }
}

export function signToken(payload) {
  return jwt.sign({ ...payload, typ: ACCESS }, accessSecret(), { expiresIn: '15m', issuer: 'cloudsentinel' });
}

export function signRefreshToken(payload) {
  return jwt.sign({ ...payload, typ: REFRESH }, refreshSecret(), { expiresIn: '7d', issuer: 'cloudsentinel' });
}

/** Verifies an access token. A refresh token, or any token without typ "access", is rejected. */
export function verifyToken(token) {
  const decoded = jwt.verify(token, accessSecret(), { issuer: 'cloudsentinel' });
  if (decoded.typ !== ACCESS) throw new AuthError('Not an access token');
  return decoded;
}

/** Verifies a refresh token. An access token is rejected. */
export function verifyRefreshToken(token) {
  const decoded = jwt.verify(token, refreshSecret(), { issuer: 'cloudsentinel' });
  if (decoded.typ !== REFRESH) throw new AuthError('Not a refresh token');
  return decoded;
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
