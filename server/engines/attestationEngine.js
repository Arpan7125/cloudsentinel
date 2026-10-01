import { logger } from '../middleware/logger.js';
import { getIntegrationStatus } from '../config/integrations.js';

/**
 * TEE remote attestation.
 *
 * Verifying a real enclave quote requires two things this process does not
 * have: attesting hardware (Intel SGX / TDX, AMD SEV-SNP) able to produce a
 * signed quote, and a network path to the manufacturer's certificate service
 * (Intel PCS, AMD KDS) to validate it against a root of trust.
 *
 * Without an attestation provider configured, this engine performs no checks
 * and reports `configured: false`. It does not compare hashes, score health, or
 * return a pass/fail. A verdict that isn't backed by a verified quote is not a
 * weaker verdict — it is a false one, and this is the highest-stakes surface in
 * the product for that.
 */
export class AttestationEngine {
  constructor(repos, eventBus) {
    this.repos = repos;
    this.eventBus = eventBus;
    this.timer = null;
  }

  start() {
    const { attestation } = getIntegrationStatus();
    if (!attestation.configured) {
      logger.warn(
        '[Attestation Engine] No attestation provider configured '
        + `(set ${attestation.requires.join(', ')}). Remote attestation is unavailable; `
        + 'no integrity checks will run.'
      );
      return;
    }

    logger.info(`[Attestation Engine] Provider configured: ${attestation.provider}. Starting 10m verification cycle.`);
    this.timer = setInterval(() => this.tick(), 600000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Current availability, surfaced verbatim by the API and UI. */
  getStatus() {
    const { attestation } = getIntegrationStatus();
    return {
      configured: attestation.configured,
      provider: attestation.provider,
      requires: attestation.requires,
      detail: attestation.detail,
    };
  }

  async tick() {
    const { attestation } = getIntegrationStatus();
    if (!attestation.configured) return;

    // A provider URL is set, but this build ships no client for Intel PCS or
    // AMD KDS. Rather than fake the exchange, refuse and say so — wiring a real
    // provider client is the remaining work, and it is tracked as such.
    logger.error(
      '[Attestation Engine] ATTESTATION_PROVIDER_URL is set, but no provider client is '
      + 'implemented in this build. No quotes were verified. Remove the variable to return '
      + 'the dashboard to an explicit "not connected" state.'
    );
  }

  /**
   * Verifies a workload's quote. Always reports unavailability while no
   * provider client exists — never a status derived from comparing two
   * database columns.
   */
  async verifyWorkload(workloadId) {
    const status = this.getStatus();
    return {
      workloadId,
      verified: false,
      status: 'unavailable',
      reason: status.configured
        ? 'An attestation provider URL is configured, but this build has no provider client implemented.'
        : 'No attestation provider is connected.',
      requires: status.requires,
      detail: status.detail,
      checkedAt: new Date().toISOString(),
    };
  }
}
