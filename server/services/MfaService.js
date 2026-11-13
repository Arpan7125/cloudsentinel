import {
  generateSecret, verifyCode, otpauthUri, sealSecret, openSecret,
  generateRecoveryCode, hashRecoveryCode, RECOVERY_CODE_COUNT,
} from '../lib/totp.js';
import { ConflictError, NotFoundError } from '../middleware/errorHandler.js';

const TOTP_FORMAT = /^\d{6}$/;

/**
 * TOTP second factor for user accounts, with one-time recovery codes.
 *
 * Enrolment is two-step: `beginSetup` stores a new secret as pending and
 * returns it once; `enable` turns it on only after the user proves their
 * authenticator produces valid codes, and returns a set of recovery codes,
 * also shown once. Every accepted TOTP code advances `totp_last_step`, so no
 * code can be used twice; every recovery code is marked used when accepted.
 *
 * Wherever a TOTP code is accepted (sign-in, turning MFA off, new recovery
 * codes) a recovery code is accepted instead, so someone who has lost their
 * phone can still sign in and re-enrol.
 */
export class MfaService {
  constructor(db, auditService) {
    this.db = db;
    this.audit = auditService;
  }

  _user(userId) {
    const user = this.db.prepare('SELECT id, username, totp_secret, totp_enabled, totp_last_step FROM users WHERE id=?').get(userId);
    if (!user) throw new NotFoundError('User not found');
    return user;
  }

  _remaining(userId) {
    return this.db.prepare('SELECT COUNT(*) AS n FROM mfa_recovery_codes WHERE user_id=? AND used_at IS NULL').get(userId).n;
  }

  status(userId) {
    const user = this._user(userId);
    const enabled = user.totp_enabled === 1;
    return {
      enabled,
      method: enabled ? 'TOTP' : null,
      recoveryCodesRemaining: enabled ? this._remaining(userId) : 0,
    };
  }

  isEnabled(user) {
    return user.totp_enabled === 1;
  }

  /** Generates and stores a pending secret. Shown to the user once, here. */
  beginSetup(userId, auditCtx) {
    const user = this._user(userId);
    if (user.totp_enabled === 1) throw new ConflictError('Two-factor authentication is already enabled');

    const secret = generateSecret();
    this.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=0, totp_last_step=NULL WHERE id=?')
      .run(sealSecret(secret), userId);
    this.audit.log({ ...auditCtx, action: 'MFA_SETUP_STARTED', targetType: 'user', targetId: userId });

    return { secret, otpauthUri: otpauthUri(secret, user.username) };
  }

  /**
   * Confirms enrolment with a code from the authenticator. Returns the new
   * recovery codes (plain text, the only time they exist as such), or null
   * when the code is wrong.
   */
  enable(userId, code, auditCtx) {
    const user = this._user(userId);
    if (user.totp_enabled === 1) throw new ConflictError('Two-factor authentication is already enabled');
    if (!user.totp_secret) throw new ConflictError('Start setup before confirming a code');

    const step = verifyCode(openSecret(user.totp_secret), code);
    this.audit.log({
      ...auditCtx, action: 'MFA_ENABLE', targetType: 'user', targetId: userId, outcome: step === null ? 'FAILURE' : 'SUCCESS',
    });
    if (step === null) return null;

    this.db.prepare('UPDATE users SET totp_enabled=1, totp_last_step=? WHERE id=?').run(step, userId);
    return this._issueRecoveryCodes(userId);
  }

  /** Turns MFA off. Requires a current code or a recovery code, so a stolen session cannot do it. */
  disable(userId, code, auditCtx) {
    const user = this._user(userId);
    if (user.totp_enabled !== 1) throw new ConflictError('Two-factor authentication is not enabled');

    const ok = this._consume(user, code, auditCtx);
    this.audit.log({
      ...auditCtx, action: 'MFA_DISABLE', targetType: 'user', targetId: userId, outcome: ok ? 'SUCCESS' : 'FAILURE',
    });
    if (!ok) return false;

    this.db.prepare('UPDATE users SET totp_secret=NULL, totp_enabled=0, totp_last_step=NULL WHERE id=?').run(userId);
    this.db.prepare('DELETE FROM mfa_recovery_codes WHERE user_id=?').run(userId);
    return true;
  }

  /**
   * Replaces all recovery codes with a new set, after checking a current code
   * (or one recovery code). Returns the new codes, or null when the code is wrong.
   */
  regenerateRecoveryCodes(userId, code, auditCtx) {
    const user = this._user(userId);
    if (user.totp_enabled !== 1) throw new ConflictError('Two-factor authentication is not enabled');

    const ok = this._consume(user, code, auditCtx);
    this.audit.log({
      ...auditCtx, action: 'MFA_RECOVERY_CODES_REGENERATED', targetType: 'user', targetId: userId, outcome: ok ? 'SUCCESS' : 'FAILURE',
    });
    return ok ? this._issueRecoveryCodes(userId) : null;
  }

  /** Verifies a sign-in code (TOTP or recovery) and consumes it. */
  verifyLogin(user, code, auditCtx = { actor: user.username }) {
    return this._consume(user, code, auditCtx);
  }

  /**
   * Checks a TOTP code or a recovery code and uses it up. A six-digit input is
   * only ever treated as TOTP; anything else only as a recovery code.
   */
  _consume(user, code, auditCtx) {
    if (TOTP_FORMAT.test(code)) {
      const step = verifyCode(openSecret(user.totp_secret), code, { lastStep: user.totp_last_step });
      if (step === null) return false;
      this.db.prepare('UPDATE users SET totp_last_step=? WHERE id=?').run(step, user.id);
      user.totp_last_step = step;
      return true;
    }

    const row = this.db.prepare('SELECT id FROM mfa_recovery_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL')
      .get(user.id, hashRecoveryCode(code));
    if (!row) return false;
    this.db.prepare("UPDATE mfa_recovery_codes SET used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(row.id);
    const remaining = this._remaining(user.id);
    this.audit.log({
      ...auditCtx, action: 'MFA_RECOVERY_CODE_USED', targetType: 'user', targetId: user.id, meta: { remaining },
    });
    return true;
  }

  _issueRecoveryCodes(userId) {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
    this.db.prepare('DELETE FROM mfa_recovery_codes WHERE user_id=?').run(userId);
    const insert = this.db.prepare('INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES (?,?)');
    for (const c of codes) insert.run(userId, hashRecoveryCode(c));
    return codes;
  }
}
