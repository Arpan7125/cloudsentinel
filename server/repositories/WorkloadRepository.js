import { createHash, randomBytes } from 'crypto';

export class WorkloadRepository {
  constructor(db) { this.db = db; }

  findAll() {
    return this.db.prepare('SELECT * FROM tee_workloads ORDER BY created_at DESC').all().map(this._parse);
  }

  findById(id) {
    const row = this.db.prepare('SELECT * FROM tee_workloads WHERE id=?').get(id);
    return row ? this._parse(row) : null;
  }

  updateAttestation(id, { attestationStatus, currentHash, attestationHealth }) {
    this.db.prepare(`UPDATE tee_workloads SET attestation_status=?,current_hash=?,attestation_health=?,last_attested=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`)
      .run(attestationStatus, currentHash, attestationHealth, id);
  }

  updateMetrics(id, { cpuUsage, memoryUsage }) {
    this.db.prepare('UPDATE tee_workloads SET cpu_usage=?,memory_usage=? WHERE id=?')
      .run(cpuUsage, memoryUsage, id);
  }

  /**
   * Registers a workload. It starts unattested: no measurement, no health, no
   * resource metrics. The expected (golden) measurement is whatever the
   * operator supplies, or empty until they do.
   */
  create({ id, name, type, provider, goldenHash }) {
    this.db.prepare(`INSERT INTO tee_workloads
      (id, name, type, provider, status, attestation_status, golden_hash, current_hash, attestation_health, cpu_usage, memory_usage)
      VALUES (?,?,?,?,'pending','pending',?,'',0,0,0)`)
      .run(id, name, type, provider, goldenHash ?? '');
    return this.findById(id);
  }

  countByStatus(status) {
    return this.db.prepare('SELECT COUNT(*) as c FROM tee_workloads WHERE attestation_status=?').get(status).c;
  }

  /**
   * Mean attestation health across workloads that have actually been attested,
   * or null when none have. Null renders as "—"; a never-attested workload has
   * no health, so it must not contribute the column default to the mean.
   */
  avgHealth() {
    const row = this.db.prepare('SELECT COUNT(*) as n, AVG(attestation_health) as avg FROM tee_workloads WHERE last_attested IS NOT NULL').get();
    return row && row.n > 0 ? row.avg : null;
  }

  newHash() {
    return createHash('sha256').update(randomBytes(32)).digest('hex');
  }

  _parse(row) {
    return {
      id: row.id, name: row.name, type: row.type, provider: row.provider,
      status: row.status, attestationStatus: row.attestation_status,
      goldenHash: row.golden_hash || null, measurement: row.current_hash || null,
      // Health and resource metrics are only real once something has reported
      // them; before the first attestation they are null, not column defaults.
      attestationHealth: row.last_attested ? row.attestation_health : null,
      cpuUsage: row.last_attested ? row.cpu_usage : null,
      memoryUsage: row.last_attested ? row.memory_usage : null,
      lastAttested: row.last_attested, createdAt: row.created_at,
    };
  }
}
