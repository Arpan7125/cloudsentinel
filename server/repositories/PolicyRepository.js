export class PolicyRepository {
  constructor(db) { this.db = db; }

  findAll() {
    return this.db.prepare('SELECT * FROM zta_policies ORDER BY type ASC').all().map(this._parse);
  }

  findById(id) {
    const row = this.db.prepare('SELECT * FROM zta_policies WHERE id=?').get(id);
    return row ? this._parse(row) : null;
  }

  create({ id, name, description, type, status, enforcementMode, ruleCount, regoPolicy }) {
    this.db.prepare(`INSERT INTO zta_policies
      (id, name, description, type, status, enforcement_mode, rule_count, violations, rego_policy)
      VALUES (?,?,?,?,?,?,?,0,?)`)
      .run(id, name, description, type, status, enforcementMode, ruleCount, regoPolicy ?? '');
    return this.findById(id);
  }

  countEnabled() {
    return this.db.prepare("SELECT COUNT(*) as c FROM zta_policies WHERE status='enabled'").get().c;
  }

  incrementViolations(id) {
    this.db.prepare(`UPDATE zta_policies 
      SET violations = violations + 1, last_evaluated = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id=?`)
      .run(id);
  }

  updateStatus(id, status) {
    this.db.prepare('UPDATE zta_policies SET status=? WHERE id=?').run(status, id);
  }

  updateLastEvaluated(id) {
    this.db.prepare(`UPDATE zta_policies SET last_evaluated = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`).run(id);
  }

  _parse(row) {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      type: row.type,
      status: row.status,
      enforcementMode: row.enforcement_mode,
      affectedResources: row.affected_resources,
      lastEvaluated: row.last_evaluated,
      createdAt: row.created_at,
      ruleCount: row.rule_count,
      violations: row.violations,
      regoPolicy: row.rego_policy,
    };
  }
}
