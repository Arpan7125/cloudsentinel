export class PqcRepository {
  constructor(db) { this.db = db; }

  findInventory() {
    return this.db.prepare('SELECT * FROM pqc_services ORDER BY security_level DESC').all().map(this._parseService);
  }

  findServiceById(id) {
    const row = this.db.prepare('SELECT * FROM pqc_services WHERE id=?').get(id);
    return row ? this._parseService(row) : null;
  }

  createService(f) {
    this.db.prepare(`INSERT INTO pqc_services
      (id, name, short_name, type, nist_status, deployment_status, migration_progress, affected_systems,
       key_size, security_level, data_sensitivity, retention_years, quantum_timeline, description)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(f.id, f.name, f.shortName, f.type, f.nistStatus, f.deploymentStatus, f.migrationProgress,
        f.affectedSystems, f.keySize, f.securityLevel, f.dataSensitivity, f.retentionYears,
        f.quantumTimeline, f.description ?? '');
    return this.findServiceById(f.id);
  }

  updateService(id, { migrationProgress, deploymentStatus }) {
    this.db.prepare(`UPDATE pqc_services SET migration_progress=?, deployment_status=?,
      last_audited=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`)
      .run(migrationProgress, deploymentStatus, id);
    return this.findServiceById(id);
  }

  updateProgress(id, progress) {
    this.db.prepare('UPDATE pqc_services SET migration_progress=? WHERE id=?').run(progress, id);
  }

  findMigrationTasks() {
    return this.db.prepare('SELECT * FROM pqc_migration_tasks ORDER BY priority DESC').all().map(this._parseTask);
  }

  /**
   * Mean migration progress across registered services, or null when none are
   * registered. Null, not 0: "no services are being tracked" and "tracked
   * services have made zero progress" are different facts, and rendering the
   * first as 0% states the second.
   */
  avgMigrationProgress() {
    const r = this.db
      .prepare("SELECT COUNT(*) as n, AVG(migration_progress) as avg FROM pqc_services WHERE deployment_status != 'deprecated'")
      .get();
    return r && r.n > 0 ? Math.round(r.avg) : null;
  }

  _parseService(row) {
    const risk = (row.data_sensitivity * row.retention_years) / row.quantum_timeline;
    return {
      id: row.id, name: row.name, shortName: row.short_name, type: row.type,
      nistStatus: row.nist_status, deploymentStatus: row.deployment_status,
      migrationProgress: row.migration_progress, affectedSystems: row.affected_systems,
      keySize: row.key_size, securityLevel: row.security_level,
      dataSensitivity: row.data_sensitivity, retentionYears: row.retention_years,
      quantumTimeline: row.quantum_timeline, quantumRisk: Math.round(risk * 10) / 10,
      description: row.description, lastAudited: row.last_audited,
    };
  }

  _parseTask(row) {
    return {
      id: row.id, system: row.system_name,
      currentAlgorithm: row.current_algorithm, targetAlgorithm: row.target_algorithm,
      progress: row.progress, dueDate: row.due_date, priority: row.priority, owner: row.owner,
    };
  }
}
