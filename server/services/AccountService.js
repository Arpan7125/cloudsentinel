import bcrypt from 'bcryptjs';
import { NotFoundError } from '../middleware/errorHandler.js';

/** Password changes for the signed-in user. */
export class AccountService {
  constructor(db, sessionRepo, auditService) {
    this.db = db;
    this.sessions = sessionRepo;
    this.audit = auditService;
  }

  /**
   * Replaces the user's password after checking the current one, then ends
   * every other active session of theirs, so a password that leaked stops
   * working everywhere at once. The session making the change stays signed in.
   * Returns false when the current password is wrong.
   */
  async changePassword(userId, currentSessionId, currentPassword, newPassword, auditCtx) {
    const user = this.db.prepare('SELECT id, username, password_hash FROM users WHERE id=?').get(userId);
    if (!user) throw new NotFoundError('User not found');

    if (!(await bcrypt.compare(currentPassword, user.password_hash))) {
      this.audit.log({ ...auditCtx, action: 'PASSWORD_CHANGE', outcome: 'FAILURE', targetType: 'user', targetId: userId, meta: { reason: 'Current password incorrect' } });
      return { ok: false };
    }

    const hash = await bcrypt.hash(newPassword, 12);
    this.db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash, userId);

    const others = this.sessions.findAll({ status: 'active' })
      .filter((s) => s.username === user.username && s.id !== currentSessionId);
    for (const s of others) this.sessions.revoke(s.id);

    this.audit.log({
      ...auditCtx, action: 'PASSWORD_CHANGE', targetType: 'user', targetId: userId,
      meta: { otherSessionsEnded: others.length },
    });
    return { ok: true, otherSessionsEnded: others.length };
  }
}
