import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { corsMiddleware, helmetMiddleware, requestId } from '../middleware/security.js';
import { errorHandler } from '../middleware/errorHandler.js';
import {
  requireAuth, setSessionValidator, signToken, signRefreshToken, verifyToken, verifyRefreshToken,
} from '../middleware/auth.js';
import { createHealthRoutes } from '../routes/health.js';
import { parseCloudEvent } from '../routes/events.js';
import { DemoFullError } from './DemoSandboxes.js';
import { LIVE_EVENTS } from './sampleData.js';

// Together these bound what one copy can store to about 800 KB.
const MAX_WRITES = 100;
const MAX_BODY = '8kb';
// A token lasts 15 minutes and a copy 2 hours; the rest is for reconnecting.
const MAX_REFRESHES = 100;
const MAX_EVENTS = 25;

const limiter = (max) => rateLimit({
  windowMs: 60_000,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json(
    ApiResponse.error('Too many requests. Wait a minute and try again.', 'ERR_RATE_LIMITED', 429)
  ),
});

function refuse(req, res) {
  res.status(403).json(ApiResponse.error('This is turned off in the public demo.', 'ERR_DEMO_DISABLED', 403));
}

/** The session id named by the request's access token, or by its refresh cookie. */
function sessionIdOf(req) {
  const header = req.headers.authorization;
  const candidates = [
    [header?.startsWith('Bearer ') ? header.slice(7) : null, verifyToken],
    [req.cookies['cs-refresh-token'], verifyRefreshToken],
  ];
  for (const [token, verify] of candidates) {
    if (!token) continue;
    try {
      return verify(token).sid;
    } catch {
      // Expired or invalid: try the next one.
    }
  }
  return null;
}

/**
 * The public demo: starts private copies, turns off what makes no sense in one,
 * and hands every other request to the copy its token belongs to.
 */
export function createDemoApp(sandboxes, { trustProxy = 'loopback', limits = {} } = {}) {
  const app = express();
  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');
  setSessionValidator((sid) => sandboxes.isActive(sid));

  app.use(requestId, helmetMiddleware, corsMiddleware, cookieParser());
  app.use('/api', limiter(limits.requestsPerMinute ?? 300));
  app.use('/api', express.json({ limit: MAX_BODY }));

  app.get('/api/v1/demo/status', (req, res) => {
    res.json(ApiResponse.success({ enabled: true, idleMinutes: Math.round(sandboxes.limits.idleMs / 60_000) }));
  });

  app.post('/api/v1/demo/start', limiter(limits.startsPerMinute ?? 6), async (req, res, next) => {
    try {
      const { sid, user } = await sandboxes.create(req.ip);
      const payload = { id: user.id, username: user.username, role: user.role, sid };
      res.cookie('cs-refresh-token', signRefreshToken(payload), {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: sandboxes.limits.maxAgeMs,
      });
      res.status(201).json(ApiResponse.success({
        token: signToken(payload),
        expiresIn: 900,
        user: { username: user.username, role: user.role },
      }));
    } catch (err) {
      if (err instanceof DemoFullError) {
        return res.status(503).json(ApiResponse.error(err.message, 'ERR_DEMO_FULL', 503));
      }
      next(err);
    }
  });

  // Sends the next sample finding through the same parser and service as the
  // real webhook. The visitor chooses when, not what.
  app.post('/api/v1/demo/event', requireAuth, (req, res, next) => {
    try {
      const sandbox = sandboxes.get(req.user.sid);
      if (sandbox.eventsSent >= MAX_EVENTS) {
        return res.status(429).json(ApiResponse.error(
          `Each demo copy accepts ${MAX_EVENTS} sample findings.`, 'ERR_RATE_LIMITED', 429
        ));
      }
      sandbox.lastUsedAt = Date.now();
      const input = parseCloudEvent(LIVE_EVENTS[sandbox.eventsSent % LIVE_EVENTS.length]);
      sandbox.eventsSent += 1;
      const threat = sandbox.container.services.threats.create(input, {
        actor: 'demo:sample-event',
        ipAddress: req.ip,
        requestId: req.id,
      });
      res.status(201).json(ApiResponse.success({ threatId: threat.id, title: threat.title, source: threat.source }));
    } catch (err) {
      next(err);
    }
  });

  // A copy has no password to sign in with again, so account settings would
  // only lock the visitor out; alert emails would go to strangers.
  app.post([
    '/api/v1/auth/login',
    '/api/v1/auth/password',
    '/api/v1/auth/mfa/*action',
    '/api/v1/auth/google/*action',
    '/api/v1/config',
  ], refuse);
  app.delete('/api/v1/auth/google', refuse);

  app.use('/api', (req, res, next) => {
    const sandbox = sandboxes.get(sessionIdOf(req));
    if (!sandbox) return next();

    const isLogout = /^\/v1\/auth\/logout\/?$/i.test(req.path);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isLogout) {
      const isAuth = /^\/v1\/auth\//i.test(req.path);
      const used = isAuth ? (sandbox.refreshes += 1) : (sandbox.writes += 1);
      if (used > (isAuth ? MAX_REFRESHES : MAX_WRITES)) {
        return res.status(429).json(ApiResponse.error(
          'This demo copy has reached its limit of changes. Sign out and start a new one.', 'ERR_RATE_LIMITED', 429
        ));
      }
    }
    sandbox.lastUsedAt = Date.now();
    if (isLogout) {
      res.on('finish', () => sandboxes.dispose(sandbox.sid));
    }
    // Restore the full path; app.use strips the mount point.
    req.url = req.originalUrl;
    sandbox.app(req, res, next);
  });

  // Requests that belong to no copy.
  app.use('/api/v1', createHealthRoutes());
  app.get('/api/v1/auth/google/config', (req, res) => res.json(ApiResponse.success({ configured: false })));
  app.post('/api/v1/auth/logout', (req, res) => {
    res.clearCookie('cs-refresh-token');
    res.json(ApiResponse.success({ message: 'Logged out successfully' }));
  });
  app.use('/api', (req, res) => {
    res.status(401).json(ApiResponse.error('This demo copy has ended. Start a new one.', 'ERR_UNAUTHORIZED', 401));
  });
  app.use(errorHandler);

  return app;
}
