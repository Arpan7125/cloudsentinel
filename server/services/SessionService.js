import { randomBytes } from 'crypto';
import { Events } from '../eventBus.js';
import { NotFoundError, ConflictError } from '../middleware/errorHandler.js';

/** Lifetime of a login session; matches the refresh-token lifetime. */
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Loopback and private (RFC 1918 / RFC 4193) addresses, i.e. the internal network. */
function isInternalAddress(ip) {
  const v4 = ip.replace(/^::ffff:/, '');
  return ip === '::1'
    || /^127\./.test(v4)
    || /^10\./.test(v4)
    || /^192\.168\./.test(v4)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(v4)
    || /^f[cd][0-9a-f]{2}:/i.test(ip);
}

export class SessionService {
  constructor(sessionRepo, eventBus, auditService, ztaEngine) {
    this.repo = sessionRepo;
    this.eventBus = eventBus;
    this.audit = auditService;
    this.zta = ztaEngine;
  }

  /**
   * Opens a Zero-Trust session for a successful login and scores it.
   *
   * Only what the server can observe is recorded. A password login carries no
   * MFA factor and no device posture (EDR, disk encryption, patch level), so
   * those are stored as absent, and the engine scores them accordingly. That
   * is the zero-trust position: an unverified device earns no device trust.
   * The network segment is "vpc" for loopback/private source addresses and
   * "internet" otherwise; IP reputation is "unknown" because no reputation
   * feed is connected. Location is left empty because no geolocation lookup is
   * configured, and geo-velocity is 0 because there is no prior location to
   * travel from.
   */
  startFromLogin(user, ipAddress) {
    const now = new Date();
    const ip = ipAddress || 'unknown';
    const attributes = {
      id: randomBytes(8).toString('hex'),
      userId: user.id,
      username: user.username,
      email: user.email,
      ipAddress: ip,
      location: '',
      deviceStatus: 'non-compliant',
      mfaStatus: 'none',
      mfaMethod: 'none',
      role: user.role,
      edrActive: false,
      diskEncrypted: false,
      osPatch: 'unknown',
      networkSegment: isInternalAddress(ip) ? 'vpc' : 'internet',
      ipReputation: 'unknown',
      geoVelocity: 0,
      loginHour: now.getHours(),
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
    };

    const scores = this.zta.evaluateTrust(attributes);
    return this.repo.create({ ...attributes, scores });
  }

  /** Whether a token's session may still be used. */
  isActive(sessionId) {
    const session = sessionId ? this.repo.findById(sessionId) : null;
    return Boolean(session && session.status === 'active' && new Date(session.expiresAt) > new Date());
  }

  /** Ends a session at logout. Silently ignores unknown or already-ended sessions. */
  end(sessionId) {
    const session = sessionId ? this.repo.findById(sessionId) : null;
    if (session && session.status === 'active') this.repo.revoke(sessionId);
  }

  findAll(filters) {
    return this.repo.findAll(filters);
  }

  findById(id) {
    const session = this.repo.findById(id);
    if (!session) throw new NotFoundError(`Session with ID ${id} not found`);
    return session;
  }

  /** Aggregate trust posture across active sessions. Nulls when there are none. */
  getPosture() {
    return this.repo.avgSubScores();
  }

  revoke(id, auditCtx) {
    const session = this.findById(id);
    if (session.status === 'revoked') {
      throw new ConflictError(`Session ${id} is already revoked`);
    }

    this.repo.revoke(id);

    this.eventBus.emit(Events.SESSION_REVOKED, {
      sessionId: id,
      revokedBy: auditCtx.actor,
      timestamp: new Date().toISOString()
    });

    this.audit.log({
      ...auditCtx,
      action: 'SESSION_REVOKED',
      targetType: 'session',
      targetId: id,
      meta: { username: session.username }
    });

    return { sessionId: id, status: 'revoked', revokedAt: new Date().toISOString() };
  }
}
