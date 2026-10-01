import { generateSecret, verifyCode, otpauthUri, sealSecret, openSecret } from '../lib/totp.js';
import { ConflictError, NotFoundError } from '../middleware/errorHandler.js';

/**
 * TOTP second factor for user accounts.
 *
 * Enrolment is two-step: `beginSetup` stores a new secret as pending and
 * returns it once; `enable` turns it on only after the user proves their
 * authenticator produces valid codes. Every accepted code advances
 * `totp_last_step`, so no code can be used twice.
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

  status(userId) {
    const user = this._user(userId);
    return { enabled: user.totp_enabled === 1, method: user.totp_enabled === 1 ? 'TOTP' : null };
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

  /** Confirms enrolment with a code from the authenticator. */
  enable(userId, code, auditCtx) {
    const user = this._user(userId);
    if (user.totp_enabled === 1) throw new ConflictError('Two-factor authentication is already enabled');
    if (!user.totp_secret) throw new ConflictError('Start setup before confirming a code');

    const step = verifyCode(openSecret(user.totp_secret), code);
    this.audit.log({
      ...auditCtx, action: 'MFA_ENABLE', targetType: 'user', targetId: userId, outcome: step === null ? 'FAILURE' : 'SUCCESS',
    });
    if (step === null) return false;

    this.db.prepare('UPDATE users SET totp_enabled=1, totp_last_step=? WHERE id=?').run(step, userId);
    return true;
  }

  /** Turns MFA off. Requires a current code so a stolen session cannot do it. */
  disable(userId, code, auditCtx) {
    const user = this._user(userId);
    if (user.totp_enabled !== 1) throw new ConflictError('Two-factor authentication is not enabled');

    const step = verifyCode(openSecret(user.totp_secret), code, { lastStep: user.totp_last_step });
    this.audit.log({
      ...auditCtx, action: 'MFA_DISABLE', targetType: 'user', targetId: userId, outcome: step === null ? 'FAILURE' : 'SUCCESS',
    });
    if (step === null) return false;

    this.db.prepare('UPDATE users SET totp_secret=NULL, totp_enabled=0, totp_last_step=NULL WHERE id=?').run(userId);
    return true;
  }

  /** Verifies a login code and consumes it. */
  verifyLogin(user, code) {
    const step = verifyCode(openSecret(user.totp_secret), code, { lastStep: user.totp_last_step });
    if (step === null) return false;
    this.db.prepare('UPDATE users SET totp_last_step=? WHERE id=?').run(step, user.id);
    return true;
  }
}
