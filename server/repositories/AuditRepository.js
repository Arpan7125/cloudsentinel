export class AuditRepository {
  constructor(db) { this.db = db; }

  insert(log) {
    const stmt = this.db.prepare(`
      INSERT INTO audit_log (actor, action, target_type, target_id, outcome, ip_address, request_id, meta)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      log.actor,
      log.action,
      log.targetType || null,
      log.targetId || null,
      log.outcome || 'SUCCESS',
      log.ipAddress || null,
      log.requestId || null,
      log.meta || '{}'
    );
  }

  findAll({ actor, action, limit = 50 } = {}) {
    let sql = 'SELECT * FROM audit_log WHERE 1=1';
    const params = [];
    if (actor) { sql += ' AND actor=?'; params.push(actor); }
    if (action) { sql += ' AND action=?'; params.push(action); }
    sql += ' ORDER BY timestamp DESC LIMIT ?';
    params.push(limit);
    return this.db.prepare(sql).all(...params).map(this._parse);
  }

  countTotal() {
    return this.db.prepare('SELECT COUNT(*) as c FROM audit_log').get().c;
  }

  _parse(row) {
    return {
      id: row.id,
      timestamp: row.timestamp,
      actor: row.actor,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      outcome: row.outcome,
      ipAddress: row.ip_address,
      requestId: row.request_id,
      meta: JSON.parse(row.meta || '{}'),
    };
  }
}
