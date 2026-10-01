import { randomBytes } from 'crypto';
import { Events } from '../eventBus.js';
import { NotFoundError, ConflictError } from '../middleware/errorHandler.js';

/** Lifetime of a login session; matches the refresh-token lifetime. */
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const isLoopback = (ip) => ip === '::1' || /^(::ffff:)?127\./.test(ip);

/** Whether two addresses identify the same machine (any loopback form counts as one). */
function sameMachine(a, b) {
  if (isLoopback(a) && isLoopback(b)) return true;
  return a.replace(/^::ffff:/, '') === b.replace(/^::ffff:/, '');
}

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
   * Only what the server can observe is recorded. MFA is "verified" only when
   * the login included a valid TOTP code. Device posture (EDR, disk
   * encryption, patch level) is absent until a device agent reports it (see
   * applyDevicePosture), and the engine scores it accordingly. That is the
   * zero-trust position: an unverified device earns no device trust.
   * The network segment is "vpc" for loopback/private source addresses and
   * "internet" otherwise; IP reputation is "unknown" because no reputation
   * feed is connected. Location is left empty because no geolocation lookup is
   * configured, and geo-velocity is 0 because there is no prior location to
   * travel from.
   */
  startFromLogin(user, ipAddress, { mfaVerified = false } = {}) {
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
      // TOTP is the only second factor this platform verifies.
      mfaStatus: mfaVerified ? 'verified' : 'none',
      mfaMethod: mfaVerified ? 'TOTP' : 'none',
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

  /**
   * Applies a device agent's posture report to the reporting user's active
   * sessions from the same address, rescoring each one.
   *
   * Matching on source address binds the report to the machine the browser is
   * running on: an agent on one laptop cannot raise the trust of a session
   * opened from another. A device is "compliant" only when endpoint protection
   * is running, the system disk is encrypted, and patches are no more than one
   * cycle behind.
   */
  applyDevicePosture(report, sourceIp, auditCtx) {
    const sessions = this.repo.findAll({ status: 'active' })
      .filter((s) => s.username === report.username && sameMachine(s.ipAddress, sourceIp));

    const posture = {
      edrActive: report.edrActive,
      diskEncrypted: report.diskEncrypted === true,
      osPatch: report.osPatch,
      deviceStatus: report.edrActive && report.diskEncrypted === true && ['current', '1-behind'].includes(report.osPatch)
        ? 'compliant'
        : 'non-compliant',
      source: report.source,
      hostname: report.hostname,
      reportedAt: new Date().toISOString(),
    };

    const updated = sessions.map((session) => {
      const scores = this.zta.evaluateTrust({ ...session, ...posture });
      const result = this.repo.applyPosture(session.id, posture, scores);
      if (scores.total !== session.trustScore) {
        this.eventBus.emit(Events.TRUST_SCORE_CHANGE, {
          sessionId: session.id,
          username: session.username,
          oldScore: session.trustScore,
          newScore: scores.total,
          timestamp: posture.reportedAt,
        });
      }
      return result;
    });

    this.audit.log({
      ...auditCtx,
      action: 'DEVICE_POSTURE_REPORTED',
      targetType: 'session',
      targetId: updated.map((s) => s.id).join(',') || null,
      outcome: updated.length > 0 ? 'SUCCESS' : 'FAILURE',
      meta: { username: report.username, ...posture, details: report.details ?? null, sessionsUpdated: updated.length },
    });

    return updated;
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
