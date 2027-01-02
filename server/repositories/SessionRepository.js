export class SessionRepository {
  constructor(db) { this.db = db; }

  findAll({ status } = {}) {
    let sql = 'SELECT * FROM trust_sessions WHERE 1=1';
    const params = [];
    if (status) { sql += ' AND status=?'; params.push(status); }
    sql += ' ORDER BY created_at DESC';
    return this.db.prepare(sql).all(...params).map(this._parse);
  }

  findById(id) {
    const row = this.db.prepare('SELECT * FROM trust_sessions WHERE id=?').get(id);
    return row ? this._parse(row) : null;
  }

  /**
   * Inserts a session opened by a successful login. Only attributes the server
   * actually observed are passed in; see SessionService.startFromLogin.
   */
  create(fields) {
    this.db.prepare(`INSERT INTO trust_sessions
      (id, user_id, username, email, ip_address, location, device_status, mfa_status, mfa_method, role,
       edr_active, disk_encrypted, os_patch, network_segment, ip_reputation, geo_velocity, login_hour,
       trust_score, score_identity, score_device, score_behavior, score_network, status, created_at, expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?)`)
      .run(
        fields.id, fields.userId, fields.username, fields.email, fields.ipAddress, fields.location,
        fields.deviceStatus, fields.mfaStatus, fields.mfaMethod, fields.role,
        fields.edrActive ? 1 : 0, fields.diskEncrypted ? 1 : 0, fields.osPatch, fields.networkSegment,
        fields.ipReputation, fields.geoVelocity, fields.loginHour,
        fields.scores.total, fields.scores.identity, fields.scores.device, fields.scores.behavior, fields.scores.network,
        fields.createdAt, fields.expiresAt,
      );
    return this.findById(fields.id);
  }

  /** Stores agent-reported device posture and the scores recomputed from it. */
  applyPosture(id, posture, scores) {
    this.db.prepare(`UPDATE trust_sessions SET
        device_status=?, edr_active=?, disk_encrypted=?, os_patch=?,
        posture_source=?, posture_hostname=?, posture_reported_at=?,
        trust_score=?, score_identity=?, score_device=?, score_behavior=?, score_network=?,
        updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id=?`)
      .run(
        posture.deviceStatus, posture.edrActive ? 1 : 0, posture.diskEncrypted ? 1 : 0, posture.osPatch,
        posture.source, posture.hostname ?? null, posture.reportedAt,
        scores.total, scores.identity, scores.device, scores.behavior, scores.network,
        id,
      );
    return this.findById(id);
  }

  /** Marks sessions past their expiry as revoked. Returns how many changed. */
  expireStale(nowIso = new Date().toISOString()) {
    const stale = this.db.prepare("SELECT id FROM trust_sessions WHERE status='active' AND expires_at < ?").all(nowIso);
    for (const { id } of stale) this.revoke(id);
    return stale.length;
  }

  revoke(id) {
    this.db.prepare("UPDATE trust_sessions SET status='revoked', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(id);
  }

  updateTrustScore(id, scores) {
    this.db.prepare(`UPDATE trust_sessions SET trust_score=?,score_identity=?,score_device=?,score_behavior=?,score_network=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`)
      .run(scores.total, scores.identity, scores.device, scores.behavior, scores.network, id);
  }

  countActive() {
    return this.db.prepare("SELECT COUNT(*) as c FROM trust_sessions WHERE status='active'").get().c;
  }

  avgTrustScore() {
    // Null when there are no active sessions: an empty average is not a score.
    return this.db.prepare("SELECT AVG(trust_score) as avg FROM trust_sessions WHERE status='active'").get()?.avg ?? null;
  }

  /**
   * Mean of each trust sub-score across active sessions, or null when there are
   * none. Null means "no sessions to score" and must render as such — averaging
   * an empty set to a number would invent a posture reading.
   */
  avgSubScores() {
    const row = this.db.prepare(`
      SELECT COUNT(*) as n,
             AVG(score_identity) as identity,
             AVG(score_device)   as device,
             AVG(score_behavior) as behavior,
             AVG(score_network)  as network,
             AVG(trust_score)    as total
      FROM trust_sessions WHERE status='active'
    `).get();

    if (!row || row.n === 0) {
      return { sessionCount: 0, identity: null, device: null, behavior: null, network: null, total: null };
    }

    return {
      sessionCount: row.n,
      // Not rounded: the page shows each part's points, and they should add up to the total.
      identity: row.identity,
      device: row.device,
      behavior: row.behavior,
      network: row.network,
      total: Math.round(row.total),
    };
  }

  _parse(row) {
    return {
      id: row.id, username: row.username, email: row.email,
      ipAddress: row.ip_address, location: row.location || null,
      deviceStatus: row.device_status, mfaStatus: row.mfa_status,
      mfaMethod: row.mfa_method, role: row.role,
      edrActive: !!row.edr_active, diskEncrypted: !!row.disk_encrypted,
      osPatch: row.os_patch, networkSegment: row.network_segment,
      ipReputation: row.ip_reputation, geoVelocity: row.geo_velocity,
      loginHour: row.login_hour, trustScore: row.trust_score,
      subScores: { identity: row.score_identity, device: row.score_device, behavior: row.score_behavior, network: row.score_network },
      status: row.status, createdAt: row.created_at, expiresAt: row.expires_at,
      // Null until a device agent reports; the posture fields above are then
      // unverified defaults recorded at sign-in.
      devicePosture: row.posture_reported_at
        ? { source: row.posture_source, hostname: row.posture_hostname, reportedAt: row.posture_reported_at }
        : null,
    };
  }
}
