export class OverviewService {
  constructor(repos, attestationEngine) {
    this.repos = repos;
    this.attestationEngine = attestationEngine;
  }

  /**
   * Headline counts.
   *
   * `activeThreatsChange` is measured: threats detected in the last 24 hours
   * minus those detected in the 24 hours before that. The other three have no
   * history to difference against — the platform stores only current values for
   * attestation health and PQC coverage — so their change is null and the UI
   * omits the trend indicator. They were previously hardcoded to -12, +3 and +5.
   */
  getStats() {
    // Attestation health exists only when a provider is connected and has
    // actually verified something. Without one, any number here (the column
    // default used to be 95) would be a reading nobody took.
    const attestationConfigured = this.attestationEngine?.getStatus().configured === true;
    const attestHealth = attestationConfigured ? this.repos.workloads.avgHealth() : null;
    const pqcCoverage = this.repos.pqc.avgMigrationProgress();

    return {
      activeThreats: this.repos.threats.countActive(),
      activeThreatsChange: this.repos.threats.countChangeLast24h(),
      policiesEnforced: this.repos.policies.countEnabled(),
      policiesEnforcedChange: null,
      attestationHealth: attestHealth === null ? null : Math.round(attestHealth),
      attestationHealthChange: null,
      pqcCoverage,
      pqcCoverageChange: null,
      activeSessions: this.repos.sessions.countActive(),
    };
  }

  getTimeline(days) {
    return this.repos.threats.getTimeline(days);
  }

  /** Chronological feed built from real threat rows and real audit entries. */
  getActivityEvents() {
    const threats = this.repos.threats.findAll({ limit: 5 });
    let audits = this.repos.audit.findAll({ limit: 10 });
    // In the demo, leave out the entries that filling in the sample data made.
    const loaded = audits.findIndex((a) => a.action === 'DEMO_DATA_LOADED');
    if (loaded !== -1) audits = audits.slice(0, loaded);

    const events = [];

    threats.forEach((t) => {
      events.push({
        id: `act-threat-${t.id}`,
        type: 'threat',
        message: `Security threat detected: ${t.title} (Severity: ${t.severity})`,
        timestamp: t.detectedAt,
        severity: t.severity,
      });
    });

    audits.forEach((a) => {
      let type = 'user';
      if (a.action.includes('POLICY')) type = 'policy';
      else if (a.action.includes('ATTESTATION')) type = 'attestation';
      else if (a.action.includes('COMPLIANCE')) type = 'compliance';
      else if (a.action.includes('PQC')) type = 'pqc';

      events.push({
        id: `act-audit-${a.id}`,
        type,
        message: `${a.actor} performed action: ${a.action.replace(/_/g, ' ')}`,
        timestamp: a.timestamp,
        severity: a.outcome === 'FAILURE' ? 'high' : 'info',
      });
    });

    return events.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 15);
  }
}
