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

  /** `actor` and `action` match any part, ignoring case. */
  findAll({ actor, action, limit = 50 } = {}) {
    const { where, params } = this._filter({ actor, action });
    return this.db.prepare(`SELECT * FROM audit_log ${where} ORDER BY timestamp DESC, rowid DESC LIMIT ?`)
      .all(...params, limit).map(this._parse);
  }

  count({ actor, action } = {}) {
    const { where, params } = this._filter({ actor, action });
    return this.db.prepare(`SELECT COUNT(*) as c FROM audit_log ${where}`).get(...params).c;
  }

  _filter({ actor, action }) {
    const conditions = [];
    const params = [];
    if (actor) { conditions.push('instr(lower(actor), lower(?)) > 0'); params.push(String(actor)); }
    // The dashboard shows POLICY_SIMULATED as "POLICY SIMULATED", so accept both.
    if (action) {
      conditions.push("instr(lower(action), replace(lower(?), ' ', '_')) > 0");
      params.push(String(action).trim());
    }
    return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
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
