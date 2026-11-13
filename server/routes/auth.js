import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import jwt from 'jsonwebtoken';
import {
  validate, loginSchema, mfaCodeSchema, mfaSecondFactorSchema, passwordChangeSchema, googleStartSchema, googleCompleteSchema,
} from '../middleware/validate.js';
import { loginLimiter, generalLimiter } from '../middleware/rateLimit.js';
import {
  signToken, signRefreshToken, verifyToken, verifyRefreshToken, requireAuth, accessSecret, isSessionActive,
} from '../middleware/auth.js';
import { GoogleAuthError } from '../services/GoogleAuthService.js';
import { getDb } from '../db.js';

// Short-lived cookies for the Google round trip, scoped to these routes.
// The first carries state/PKCE/nonce to the callback, so it must be SameSite=Lax:
// the callback is a top-level navigation arriving from accounts.google.com.
// The second says "Google verified this user" until the sign-in is completed
// (with a TOTP code, if the account has one).
const GOOGLE_COOKIE_PATH = '/api/v1/auth/google';
const OAUTH_COOKIE = 'cs-google-oauth';
const PENDING_COOKIE = 'cs-google-pending';

const cookieBase = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  path: GOOGLE_COOKIE_PATH,
});

// Signed with the access secret but under their own typ, so neither can be
// presented as an access or refresh token.
const signCookie = (typ, payload, expiresIn) =>
  jwt.sign({ ...payload, typ }, accessSecret(), { expiresIn, issuer: 'cloudsentinel' });
function readCookie(typ, value) {
  if (!value) return null;
  try {
    const decoded = jwt.verify(value, accessSecret(), { issuer: 'cloudsentinel' });
    return decoded.typ === typ ? decoded : null;
  } catch {
    return null;
  }
}

export function createAuthRoutes(auditService, sessionService, mfaService, accountService, googleService) {
  const router = Router();

  /**
   * Enforces TOTP for accounts that have it. Sends the error response itself
   * and returns { ok: false } when the code is missing or wrong.
   */
  function checkMfa(req, res, user, code) {
    const required = mfaService.isEnabled(user);
    if (!required) return { ok: true, required };
    if (!code) {
      res.status(401).json(ApiResponse.error(
        'Enter the 6-digit code from your authenticator app.', 'ERR_MFA_REQUIRED', 401
      ));
      return { ok: false };
    }
    if (!mfaService.verifyLogin(user, code, { actor: user.username, ipAddress: req.ip, requestId: req.id })) {
      auditService.log({
        actor: user.username,
        action: 'AUTH_LOGIN_FAILURE',
        outcome: 'FAILURE',
        ipAddress: req.ip,
        requestId: req.id,
        meta: { reason: 'Invalid or reused MFA code' }
      });
      res.status(401).json(ApiResponse.error(
        'That code is not valid or has already been used. Try the next code from your app, or a recovery code.', 'ERR_MFA_INVALID', 401
      ));
      return { ok: false };
    }
    return { ok: true, required };
  }

  /** Opens a session for a user who has passed every check and returns its tokens. */
  function issueSession(req, res, user, { mfaVerified, method }) {
    // Every login opens a Zero-Trust session; its id travels in both tokens so
    // revoking the session (or logging out) invalidates them.
    const session = sessionService.startFromLogin(user, req.ip, { mfaVerified });
    const payload = { id: user.id, username: user.username, role: user.role, sid: session.id };
    const token = signToken(payload);
    const refreshToken = signRefreshToken(payload);

    // Store refresh token as secure httpOnly cookie
    res.cookie('cs-refresh-token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    auditService.log({
      actor: user.username,
      action: 'AUTH_LOGIN_SUCCESS',
      ipAddress: req.ip,
      requestId: req.id,
      targetType: 'session',
      targetId: session.id,
      meta: { role: user.role, trustScore: session.trustScore, mfa: mfaVerified ? 'TOTP' : 'none', method }
    });

    res.json(ApiResponse.success({
      token,
      expiresIn: 900,
      user: { username: user.username, role: user.role }
    }));
  }

  router.post('/login', loginLimiter, validate(loginSchema), async (req, res, next) => {
    const { username, password, code } = req.body;
    try {
      const db = getDb();
      const user = db.prepare('SELECT * FROM users WHERE username=?').get(username);
      
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        auditService.log({
          actor: username,
          action: 'AUTH_LOGIN_FAILURE',
          outcome: 'FAILURE',
          ipAddress: req.ip,
          requestId: req.id,
          meta: { reason: 'Invalid credentials' }
        });
        return res.status(401).json(ApiResponse.error('Invalid username or password', 'ERR_UNAUTHORIZED', 401));
      }

      // Accounts with TOTP enabled need a valid, unused code as well.
      const mfa = checkMfa(req, res, user, code);
      if (!mfa.ok) return;
      issueSession(req, res, user, { mfaVerified: mfa.required, method: 'password' });
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', async (req, res) => {
    const refreshToken = req.cookies['cs-refresh-token'];
    if (!refreshToken) {
      return res.status(401).json(ApiResponse.error('Refresh token missing', 'ERR_UNAUTHORIZED', 401));
    }
    try {
      const decoded = verifyRefreshToken(refreshToken);
      if (!sessionService.isActive(decoded.sid)) {
        res.clearCookie('cs-refresh-token');
        return res.status(401).json(ApiResponse.error('Session has been revoked or has expired', 'ERR_UNAUTHORIZED', 401));
      }
      const token = signToken({ id: decoded.id, username: decoded.username, role: decoded.role, sid: decoded.sid });
      
      auditService.log({
        actor: decoded.username,
        action: 'AUTH_TOKEN_REFRESH',
        ipAddress: req.ip,
        requestId: req.id
      });

      res.json(ApiResponse.success({ token, expiresIn: 900 }));
    } catch {
      res.status(401).json(ApiResponse.error('Invalid refresh token', 'ERR_UNAUTHORIZED', 401));
    }
  });

  // ---- Password change (signed-in user, for their own account) ----

  router.post('/password', requireAuth, loginLimiter, validate(passwordChangeSchema), async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (newPassword.toLowerCase().includes(req.user.username.toLowerCase())) {
        return res.status(400).json(ApiResponse.error('The new password must not contain your username.', 'ERR_VALIDATION', 400));
      }
      const result = await accountService.changePassword(req.user.id, req.user.sid, currentPassword, newPassword, req.audit);
      if (!result.ok) {
        return res.status(400).json(ApiResponse.error('Current password is incorrect.', 'ERR_INVALID_PASSWORD', 400));
      }
      res.json(ApiResponse.success({ changed: true, otherSessionsEnded: result.otherSessionsEnded }));
    } catch (err) {
      next(err);
    }
  });

  // ---- Two-factor enrolment (signed-in user, for their own account) ----

  router.get('/mfa', requireAuth, (req, res, next) => {
    try {
      res.json(ApiResponse.success(mfaService.status(req.user.id)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/mfa/setup', requireAuth, (req, res, next) => {
    try {
      res.json(ApiResponse.success(mfaService.beginSetup(req.user.id, req.audit)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/mfa/enable', requireAuth, loginLimiter, validate(mfaCodeSchema), (req, res, next) => {
    try {
      const recoveryCodes = mfaService.enable(req.user.id, req.body.code, req.audit);
      if (!recoveryCodes) {
        return res.status(400).json(ApiResponse.error('That code is not valid. Check the time on your phone and try again.', 'ERR_MFA_INVALID', 400));
      }
      res.json(ApiResponse.success({ ...mfaService.status(req.user.id), recoveryCodes }));
    } catch (err) {
      next(err);
    }
  });

  /** Replaces the recovery codes. Needs a current code or one recovery code. */
  router.post('/mfa/recovery-codes', requireAuth, loginLimiter, validate(mfaSecondFactorSchema), (req, res, next) => {
    try {
      const recoveryCodes = mfaService.regenerateRecoveryCodes(req.user.id, req.body.code, req.audit);
      if (!recoveryCodes) {
        return res.status(400).json(ApiResponse.error('That code is not valid.', 'ERR_MFA_INVALID', 400));
      }
      res.json(ApiResponse.success({ ...mfaService.status(req.user.id), recoveryCodes }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/mfa/disable', requireAuth, loginLimiter, validate(mfaSecondFactorSchema), (req, res, next) => {
    try {
      if (!mfaService.disable(req.user.id, req.body.code, req.audit)) {
        return res.status(400).json(ApiResponse.error('That code is not valid.', 'ERR_MFA_INVALID', 400));
      }
      res.json(ApiResponse.success(mfaService.status(req.user.id)));
    } catch (err) {
      next(err);
    }
  });

  // ---- Sign in with Google (OpenID Connect) ----

  /** Public: lets the login page decide whether to show the Google button. */
  router.get('/google/config', (req, res) => {
    res.json(ApiResponse.success({ configured: googleService.isConfigured() }));
  });

  /** The signed-in user's link status, for the Account page. */
  router.get('/google', requireAuth, (req, res, next) => {
    try {
      res.json(ApiResponse.success(googleService.status(req.user.id)));
    } catch (err) {
      next(err);
    }
  });

  /**
   * Begins a Google round trip. "login" needs no session; "link" needs the
   * signed-in user, whose id is carried to the callback in the signed cookie.
   * Returns the Google URL; the page navigates there itself.
   */
  router.post('/google/start', generalLimiter, validate(googleStartSchema), (req, res, next) => {
    const proceed = () => {
      try {
        if (!googleService.isConfigured()) {
          return res.status(503).json(ApiResponse.error(
            'Sign in with Google is not configured on this server.', 'ERR_NOT_CONFIGURED', 503
          ));
        }
        const { url, state, nonce, verifier } = googleService.begin();
        const mode = req.body.mode;
        res.cookie(OAUTH_COOKIE, signCookie('google-oauth', {
          state, nonce, verifier, mode, ...(mode === 'link' ? { uid: req.user.id, sid: req.user.sid } : {}),
        }, '10m'), { ...cookieBase(), sameSite: 'lax', maxAge: 10 * 60 * 1000 });
        res.json(ApiResponse.success({ url }));
      } catch (err) {
        next(err);
      }
    };
    if (req.body.mode === 'link') return requireAuth(req, res, proceed);
    proceed();
  });

  /** Google sends the browser back here. Always answers with a redirect into the app. */
  router.get('/google/callback', async (req, res, next) => {
    try {
      const flow = readCookie('google-oauth', req.cookies[OAUTH_COOKIE]);
      res.clearCookie(OAUTH_COOKIE, { ...cookieBase(), sameSite: 'lax' });
      const back = (mode, result) =>
        res.redirect(`${mode === 'link' ? '/account' : '/login'}?google=${encodeURIComponent(result)}`);

      if (!flow) return back('login', 'expired');
      if (req.query.error) return back(flow.mode, req.query.error === 'access_denied' ? 'cancelled' : 'failed');
      if (typeof req.query.state !== 'string' || req.query.state !== flow.state || typeof req.query.code !== 'string') {
        return back(flow.mode, 'failed');
      }

      let identity;
      try {
        identity = await googleService.complete(req.query.code, flow);
      } catch (err) {
        if (!(err instanceof GoogleAuthError)) throw err;
        auditService.log({
          actor: 'anonymous', action: flow.mode === 'link' ? 'GOOGLE_LINK' : 'AUTH_LOGIN_FAILURE', outcome: 'FAILURE',
          ipAddress: req.ip, requestId: req.id, meta: { method: 'google', reason: err.message },
        });
        return back(flow.mode, err.reason === 'email_unverified' ? 'email_unverified' : 'failed');
      }

      if (flow.mode === 'link') {
        const user = getDb().prepare('SELECT id, username FROM users WHERE id=?').get(flow.uid);
        if (!user || !isSessionActive(flow.sid)) return back('link', 'expired');
        try {
          googleService.link(user.id, identity, { actor: user.username, ipAddress: req.ip, requestId: req.id });
        } catch (err) {
          if (err instanceof GoogleAuthError) return back('link', err.reason);
          throw err;
        }
        return back('link', 'linked');
      }

      const user = googleService.findUserBySub(identity.sub);
      if (!user) {
        auditService.log({
          actor: identity.email || 'anonymous', action: 'AUTH_LOGIN_FAILURE', outcome: 'FAILURE',
          ipAddress: req.ip, requestId: req.id, meta: { method: 'google', reason: 'Google account not linked' },
        });
        return back('login', 'not_linked');
      }
      res.cookie(PENDING_COOKIE, signCookie('google-pending', { uid: user.id, sub: identity.sub }, '5m'),
        { ...cookieBase(), sameSite: 'strict', maxAge: 5 * 60 * 1000 });
      back('login', 'continue');
    } catch (err) {
      next(err);
    }
  });

  /**
   * Finishes a Google sign-in started by the callback. Accounts with TOTP
   * still need their code: Google stands in for the password, not for the
   * second factor.
   */
  router.post('/google/complete', loginLimiter, validate(googleCompleteSchema), (req, res, next) => {
    try {
      const pending = readCookie('google-pending', req.cookies[PENDING_COOKIE]);
      const user = pending && getDb().prepare('SELECT * FROM users WHERE id=?').get(pending.uid);
      // The link may have been removed in the meantime.
      if (!user || user.google_sub !== pending.sub) {
        res.clearCookie(PENDING_COOKIE, { ...cookieBase(), sameSite: 'strict' });
        return res.status(401).json(ApiResponse.error(
          'The Google sign-in has expired. Start again.', 'ERR_UNAUTHORIZED', 401
        ));
      }
      const mfa = checkMfa(req, res, user, req.body.code);
      if (!mfa.ok) return;
      res.clearCookie(PENDING_COOKIE, { ...cookieBase(), sameSite: 'strict' });
      issueSession(req, res, user, { mfaVerified: mfa.required, method: 'google' });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/google', requireAuth, (req, res, next) => {
    try {
      googleService.unlink(req.user.id, req.audit);
      res.json(ApiResponse.success(googleService.status(req.user.id)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (req, res) => {
    // Ends the session named by the refresh cookie, or failing that the access
    // token. Either may already be expired; logout still succeeds.
    const candidates = [
      [req.cookies['cs-refresh-token'], verifyRefreshToken],
      [req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null, verifyToken],
    ];
    for (const [token, verify] of candidates) {
      if (!token) continue;
      try {
        const decoded = verify(token);
        if (decoded.sid) {
          sessionService.end(decoded.sid);
          auditService.log({
            actor: decoded.username,
            action: 'AUTH_LOGOUT',
            targetType: 'session',
            targetId: decoded.sid,
            ipAddress: req.ip,
            requestId: req.id,
          });
          break;
        }
      } catch {
        // Expired or invalid token: nothing to end.
      }
    }
    res.clearCookie('cs-refresh-token');
    res.json(ApiResponse.success({ message: 'Logged out successfully' }));
  });

  return router;
}
