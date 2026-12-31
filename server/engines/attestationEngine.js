import { getIntegrationStatus } from '../config/integrations.js';

/**
 * TEE remote attestation: a placeholder that never reports a verdict.
 *
 * Verifying a real enclave quote needs attesting hardware (Intel SGX / TDX, AMD
 * SEV-SNP) able to produce a signed quote, and a client for the manufacturer's
 * certificate service (Intel PCS, AMD KDS) to validate it against a root of
 * trust. This build has neither. It does not compare hashes, score health, or
 * return a pass/fail: a verdict that isn't backed by a verified quote is a
 * false one.
 */
export class AttestationEngine {
  /** Nothing to run until a provider client exists. */
  start() {}

  stop() {}

  /** Current availability, surfaced verbatim by the API and UI. */
  getStatus() {
    const { configured, provider, requires, detail } = getIntegrationStatus().attestation;
    return { configured, provider, requires, detail };
  }

  async verifyWorkload(workloadId) {
    const { requires, detail } = this.getStatus();
    return {
      workloadId,
      verified: false,
      status: 'unavailable',
      reason: 'Attestation is not implemented in this build, so nothing was checked.',
      requires,
      detail,
      checkedAt: new Date().toISOString(),
    };
  }
}
