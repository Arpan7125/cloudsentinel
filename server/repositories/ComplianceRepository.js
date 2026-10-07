export class ComplianceRepository {
  constructor(db) { this.db = db; }

  findControls({ framework } = {}) {
    let sql = 'SELECT * FROM compliance_controls WHERE 1=1';
    const params = [];
    if (framework) { sql += ' AND framework=?'; params.push(framework); }
    sql += ' ORDER BY score ASC';
    return this.db.prepare(sql).all(...params).map(this._parseControl);
  }

  findControlById(id) {
    const row = this.db.prepare('SELECT * FROM compliance_controls WHERE id=?').get(id);
    return row ? this._parseControl(row) : null;
  }

  /** The control with this ID in this framework, if one is already recorded (IDs compare case-insensitively). */
  findByControlId(framework, controlId) {
    const row = this.db.prepare('SELECT * FROM compliance_controls WHERE framework=? AND lower(control_id)=lower(?)')
      .get(framework, controlId);
    return row ? this._parseControl(row) : null;
  }

  create({ id, framework, controlId, controlName, category, status, score, maxScore, evidence, remediationDue }) {
    this.db.prepare(`INSERT INTO compliance_controls
      (id, control_id, control_name, category, framework, status, score, max_score, evidence, remediation_due)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(id, controlId, controlName, category, framework, status, score, maxScore, evidence ?? '', remediationDue ?? null);
    return this.findControlById(id);
  }

  updateControlStatus(id, { status, score, evidence }) {
    this.db.prepare(`UPDATE compliance_controls 
      SET status=?, score=?, evidence=?, last_assessed=strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id=?`)
      .run(status, score, evidence, id);
  }

  findSummaries() {
    const frameworks = ['soc2', 'iso27001', 'pci-dss', 'hipaa'];
    const displayNames = {
      soc2: 'SOC 2 Type II',
      iso27001: 'ISO/IEC 27001:2022',
      'pci-dss': 'PCI-DSS v4.0',
      hipaa: 'HIPAA Security Rule'
    };

    return frameworks.map(fw => {
      const rows = this.db.prepare('SELECT status, score FROM compliance_controls WHERE framework=?').all(fw);
      const totalControls = rows.length;
      let compliant = 0;
      let nonCompliant = 0;
      let partial = 0;
      let notApplicable = 0;
      let sumScore = 0;

      rows.forEach(r => {
        sumScore += r.score;
        if (r.status === 'compliant') compliant++;
        else if (r.status === 'non-compliant') nonCompliant++;
        else if (r.status === 'partial') partial++;
        else if (r.status === 'not-applicable') notApplicable++;
      });

      // Null with no controls: an unassessed framework has no score, and the
      // previous default of 100 reported full compliance for nothing.
      const overallScore = totalControls > 0 ? Math.round(sumScore / totalControls) : null;

      // Derived only from recorded assessments. This is not a certification —
      // the UI labels these as assessment outcomes.
      let certStatus = 'not-started';
      if (totalControls > 0) {
        if (nonCompliant > 0) certStatus = 'expired';
        else if (partial > 0) certStatus = 'in-progress';
        else certStatus = 'certified';
      }

      // The most recent assessment actually recorded. There is no audit
      // schedule in this platform, so no "next audit" date is reported; the
      // previous values were fixed offsets from today.
      const lastAssessed = this.db
        .prepare('SELECT MAX(last_assessed) as last FROM compliance_controls WHERE framework=?')
        .get(fw)?.last ?? null;

      return {
        framework: fw,
        displayName: displayNames[fw],
        overallScore,
        totalControls,
        compliant,
        nonCompliant,
        partial,
        notApplicable,
        lastAudit: lastAssessed,
        nextAudit: null,
        certificationStatus: certStatus
      };
    });
  }

  _parseControl(row) {
    return {
      id: row.id,
      controlId: row.control_id,
      controlName: row.control_name,
      category: row.category,
      framework: row.framework,
      status: row.status,
      score: row.score,
      maxScore: row.max_score,
      lastAssessed: row.last_assessed,
      evidence: row.evidence,
      remediationDue: row.remediation_due,
    };
  }
}
