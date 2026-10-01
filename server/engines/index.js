import { logger } from '../middleware/logger.js';

/**
 * Starts the background engines.
 *
 * Each engine reports its own availability. An engine whose backing integration
 * is not configured logs that fact and does no work, rather than producing
 * stand-in output to keep the dashboard looking busy.
 */
export function startEngines(container) {
  logger.info('[Engines] Starting background engines...');

  container.engines.zta.start();          // real: weighted trust scoring over stored session attributes
  container.engines.pqc.start();          // real: ML-KEM-768 / ML-DSA-65, executed on demand
  container.engines.attestation.start();  // inert unless an attestation provider is configured
  container.engines.anomaly.start();      // real: heuristic scoring, no-op while telemetry is empty

  logger.info('[Engines] Engines started.');
}
