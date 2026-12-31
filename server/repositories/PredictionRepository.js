export class PredictionRepository {
  constructor(db) { this.db = db; }

  findRecent(limit = 50) {
    return this.db.prepare('SELECT * FROM anomaly_predictions ORDER BY timestamp DESC LIMIT ?')
      .all(limit)
      .map(this._parse);
  }

  insert(prediction) {
    const stmt = this.db.prepare(`
      INSERT INTO anomaly_predictions (threat_type, predicted_severity, confidence, actual_outcome, action_taken, network_score, identity_score, data_score)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      prediction.threatType,
      prediction.predictedSeverity,
      prediction.confidence,
      prediction.actualOutcome ?? 'Pending',
      prediction.actionTaken ?? 'ALLOW',
      prediction.networkScore ?? 0.5,
      prediction.identityScore ?? 0.5,
      prediction.dataScore ?? 0.5
    );
  }

  findById(id) {
    const row = this.db.prepare('SELECT * FROM anomaly_predictions WHERE id=?').get(id);
    return row ? this._parse(row) : null;
  }

  updateOutcome(id, outcome) {
    this.db.prepare('UPDATE anomaly_predictions SET actual_outcome=? WHERE id=?').run(outcome, id);
  }

  /**
   * Outcome tallies for findings whose result has actually been recorded.
   *
   * This is not a confusion matrix and is not labelled as one: computing
   * precision, recall, or F1 needs ground-truth labels for both positives and
   * negatives, and this platform has neither. The previous version returned
   * `truePositive: 42 + matched`, `trueNegative: 110`, `falseNegative: 1` —
   * fixed numbers with no source.
   */
  getOutcomeTally() {
    const row = this.db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN actual_outcome='Matched'    THEN 1 ELSE 0 END) as matched,
        SUM(CASE WHEN actual_outcome='Mismatched' THEN 1 ELSE 0 END) as mismatched,
        SUM(CASE WHEN actual_outcome='Pending'    THEN 1 ELSE 0 END) as pending
      FROM anomaly_predictions
    `).get();

    const matched = row?.matched ?? 0;
    const mismatched = row?.mismatched ?? 0;
    const reviewed = matched + mismatched;

    return {
      total: row?.total ?? 0,
      matched,
      mismatched,
      pending: row?.pending ?? 0,
      // Share of *reviewed* findings that matched. Null until something has
      // been reviewed — there is no rate to report from zero samples.
      agreementRate: reviewed > 0 ? Math.round((matched / reviewed) * 1000) / 10 : null,
      reviewed,
    };
  }

  _parse(row) {
    return {
      id: row.id,
      timestamp: row.timestamp,
      threatType: row.threat_type,
      predictedSeverity: row.predicted_severity,
      confidence: row.confidence,
      actualOutcome: row.actual_outcome,
      scorerVersion: row.scorer_version,
      actionTaken: row.action_taken,
      scores: {
        network: row.network_score,
        identity: row.identity_score,
        data: row.data_score,
      }
    };
  }
}
