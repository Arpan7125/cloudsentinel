import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { validate, loginSchema, mfaCodeSchema, passwordChangeSchema } from '../middleware/validate.js';
import { loginLimiter } from '../middleware/rateLimit.js';
import { signToken, signRefreshToken, verifyToken, verifyRefreshToken, requireAuth } from '../middleware/auth.js';
import { getDb } from '../db.js';

export function createAuthRoutes(auditService, sessionService, mfaService, accountService) {
  const router = Router();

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
      const mfaRequired = mfaService.isEnabled(user);
      if (mfaRequired) {
        if (!code) {
          return res.status(401).json(ApiResponse.error(
            'Enter the 6-digit code from your authenticator app.', 'ERR_MFA_REQUIRED', 401
          ));
        }
        if (!mfaService.verifyLogin(user, code)) {
          auditService.log({
            actor: username,
            action: 'AUTH_LOGIN_FAILURE',
            outcome: 'FAILURE',
            ipAddress: req.ip,
            requestId: req.id,
            meta: { reason: 'Invalid or reused MFA code' }
          });
          return res.status(401).json(ApiResponse.error(
            'That code is not valid. Wait for a new code and try again.', 'ERR_MFA_INVALID', 401
          ));
        }
      }

      // Every login opens a Zero-Trust session; its id travels in both tokens so
      // revoking the session (or logging out) invalidates them.
      const session = sessionService.startFromLogin(user, req.ip, { mfaVerified: mfaRequired });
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
        actor: username,
        action: 'AUTH_LOGIN_SUCCESS',
        ipAddress: req.ip,
        requestId: req.id,
        targetType: 'session',
        targetId: session.id,
        meta: { role: user.role, trustScore: session.trustScore, mfa: mfaRequired ? 'TOTP' : 'none' }
      });

      res.json(ApiResponse.success({
        token,
        expiresIn: 900,
        user: { username: user.username, role: user.role }
      }));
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
      if (!mfaService.enable(req.user.id, req.body.code, req.audit)) {
        return res.status(400).json(ApiResponse.error('That code is not valid. Check the time on your phone and try again.', 'ERR_MFA_INVALID', 400));
      }
      res.json(ApiResponse.success({ enabled: true, method: 'TOTP' }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/mfa/disable', requireAuth, loginLimiter, validate(mfaCodeSchema), (req, res, next) => {
    try {
      if (!mfaService.disable(req.user.id, req.body.code, req.audit)) {
        return res.status(400).json(ApiResponse.error('That code is not valid.', 'ERR_MFA_INVALID', 400));
      }
      res.json(ApiResponse.success({ enabled: false, method: null }));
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
