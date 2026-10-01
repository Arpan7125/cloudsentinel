export class AttestationRepository {
  constructor(db) { this.db = db; }

  findSummary() {
    const rows = this.db.prepare('SELECT status FROM attestation_records').all();
    const totalControls = rows.length;
    let passing = 0;
    let failing = 0;
    let pending = 0;
    let skipped = 0;

    rows.forEach(r => {
      if (r.status === 'pass') passing++;
      else if (r.status === 'fail') failing++;
      else if (r.status === 'pending') pending++;
      else if (r.status === 'skip') skipped++;
    });

    // Null, not 100. With no records verified there is no posture to report,
    // and a full green ring would be the most misleading value possible here.
    const healthScore = totalControls > 0 ? Math.round((passing / totalControls) * 100) : null;

    return {
      totalControls,
      passing,
      failing,
      pending,
      skipped,
      healthScore
    };
  }

  findRecords() {
    return this.db.prepare('SELECT * FROM attestation_records ORDER BY last_checked DESC').all().map(this._parse);
  }

  updateRecordStatus(id, status, evidence) {
    this.db.prepare(`
      UPDATE attestation_records 
      SET status=?, evidence=?, last_checked=strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id=?
    `).run(status, evidence || null, id);
  }

  _parse(row) {
    return {
      id: row.id,
      resourceName: row.resource_name,
      resourceType: row.resource_type,
      provider: row.provider,
      status: row.status,
      controlId: row.control_id,
      controlName: row.control_name,
      lastChecked: row.last_checked,
      nextCheck: row.next_check,
      evidence: row.evidence,
      remediationSteps: row.remediation_steps
    };
  }
}
