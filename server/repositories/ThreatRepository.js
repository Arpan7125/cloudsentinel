export class ThreatRepository {
  constructor(db) { this.db = db; }

  findAll({ severity, status, limit = 100 } = {}) {
    let sql = 'SELECT * FROM threats WHERE 1=1';
    const params = [];
    if (severity) { sql += ' AND severity = ?'; params.push(severity); }
    if (status)   { sql += ' AND status = ?';   params.push(status); }
    sql += ' ORDER BY detected_at DESC LIMIT ?';
    params.push(limit);
    const stmt = this.db.prepare(sql);
    return stmt.all(...params).map(this._parse);
  }

  findById(id) {
    const row = this.db.prepare('SELECT * FROM threats WHERE id = ?').get(id);
    return row ? this._parse(row) : null;
  }

  /**
   * Persists a threat. Fields the source event did not supply are stored as NULL
   * rather than filled with a stand-in value — a missing risk score or source IP
   * must read as "not reported", never as a number the platform invented.
   */
  insert(threat) {
    const stmt = this.db.prepare(`
      INSERT INTO threats (title,description,severity,status,source_ip,destination_ip,protocol,category,mitre_tactic,risk_score,lat,lng,region,country,trust_score,source,target_workload,affected_resources)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const info = stmt.run(
      threat.title, threat.description, threat.severity, threat.status ?? 'active',
      threat.sourceIp ?? null, threat.destinationIp ?? null, threat.protocol ?? null, threat.category,
      threat.mitreTactic ?? null, threat.riskScore ?? null,
      threat.lat ?? null, threat.lng ?? null, threat.region ?? null, threat.country ?? null,
      threat.trustScore ?? null, threat.source ?? 'manual', threat.targetWorkload ?? null,
      JSON.stringify(threat.affectedResources ?? [])
    );
    // lastInsertRowid is SQLite's integer rowid, not the hex `id` column, so
    // look the id up through it. (It used to read as 0 because every write
    // re-exported the database, which reset it, so the fallback always ran.)
    const id = info.lastInsertRowid
      ? this.db.prepare('SELECT id FROM threats WHERE rowid = ?').get(info.lastInsertRowid)?.id
      : undefined;
    return this.findById(id ?? this._lastId());
  }

  /** Counts by severity for the active set — backs the real severity donut. */
  countBySeverity() {
    const rows = this.db
      .prepare("SELECT severity, COUNT(*) as c FROM threats WHERE status='active' GROUP BY severity")
      .all();
    const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    rows.forEach((r) => { counts[r.severity] = r.c; });
    return counts;
  }

  updateStatus(id, status) {
    // resolved_at records when the incident was closed; reopening clears it.
    this.db.prepare(`UPDATE threats SET status=?,
        resolved_at = CASE WHEN ? = 'resolved' THEN COALESCE(resolved_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) ELSE NULL END,
        updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id=?`).run(status, status, id);
    return this.findById(id);
  }

  countActive() {
    return this.db.prepare("SELECT COUNT(*) as c FROM threats WHERE status='active'").get().c;
  }

  countByStatus(status) {
    return this.db.prepare('SELECT COUNT(*) as c FROM threats WHERE status=?').get(status).c;
  }

  /**
   * Threats detected in the last 24h minus the 24h before that.
   * Null when the database holds under 48h of history — there is no prior
   * period to compare against, and reporting a change from no baseline would
   * be inventing a trend.
   */
  countChangeLast24h() {
    const oldest = this.db.prepare('SELECT MIN(detected_at) as t FROM threats').get()?.t;
    if (!oldest) return null;
    if (Date.now() - new Date(oldest).getTime() < 48 * 3600 * 1000) return null;

    const now = Date.now();
    const cutoff24 = new Date(now - 24 * 3600 * 1000).toISOString();
    const cutoff48 = new Date(now - 48 * 3600 * 1000).toISOString();

    const recent = this.db.prepare('SELECT COUNT(*) as c FROM threats WHERE detected_at >= ?').get(cutoff24).c;
    const prior = this.db.prepare('SELECT COUNT(*) as c FROM threats WHERE detected_at >= ? AND detected_at < ?')
      .get(cutoff48, cutoff24).c;

    return recent - prior;
  }

  getTimeline(days = 7) {
    const rows = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().slice(0, 10);
      const counts = ['critical','high','medium','low'].reduce((acc, sev) => {
        const r = this.db.prepare(
          "SELECT COUNT(*) as c FROM threats WHERE date(detected_at)=? AND severity=?"
        ).get(dateStr, sev);
        acc[sev] = r?.c ?? 0;
        return acc;
      }, {});
      rows.push({ date: dateStr, ...counts });
    }
    return rows;
  }

  _lastId() {
    return this.db.prepare("SELECT id FROM threats ORDER BY rowid DESC LIMIT 1").get()?.id;
  }

  _parse(row) {
    return {
      ...row,
      affectedResources: JSON.parse(row.affected_resources || '[]'),
      sourceIp: row.source_ip,
      destinationIp: row.destination_ip,
      mitreTactic: row.mitre_tactic,
      riskScore: row.risk_score,
      trustScore: row.trust_score,
      targetWorkload: row.target_workload,
      source: row.source,
      detectedAt: row.detected_at,
      updatedAt: row.updated_at,
      resolvedAt: row.resolved_at,
    };
  }
}
