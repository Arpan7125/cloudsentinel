export class AttestationService {
  constructor(attestationRepo, eventBus, auditService, attestationEngine) {
    this.repo = attestationRepo;
    this.eventBus = eventBus;
    this.audit = auditService;
    this.engine = attestationEngine;
  }

  /** Whether a real attestation provider is connected, and what it would need. */
  getStatus() {
    return this.engine.getStatus();
  }

  /**
   * Summary counts over stored attestation records, merged with integration
   * availability so a caller can never read a score without also seeing whether
   * anything was actually verified to produce it.
   */
  getSummary() {
    return { ...this.repo.findSummary(), ...this.getStatus() };
  }

  getRecords() {
    return this.repo.findRecords();
  }
}
