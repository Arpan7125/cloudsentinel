/**
 * Central registry of external integrations and whether each one is actually
 * configured in this deployment.
 *
 * Every capability the dashboard advertises resolves through here. If an
 * integration is not configured, the API reports `configured: false` and the UI
 * renders an explicit "not connected" state. Nothing in this codebase may
 * substitute a plausible-looking value for a missing integration.
 */

/** Integrations that need external credentials or a reachable service. */
export function getIntegrationStatus() {
  return {
    /**
     * Hardware TEE remote attestation (Intel PCS / AMD KDS / Azure MAA).
     * Verifying a real quote requires the attesting hardware to produce it and
     * a network path to the manufacturer's certificate service. Neither is
     * available in a local demo, so this is off unless explicitly wired up.
     */
    attestation: {
      id: 'attestation',
      label: 'TEE Remote Attestation',
      configured: Boolean(process.env.ATTESTATION_PROVIDER_URL),
      provider: process.env.ATTESTATION_PROVIDER || null,
      requires: ['ATTESTATION_PROVIDER', 'ATTESTATION_PROVIDER_URL'],
      detail:
        'Quote verification requires a hardware TEE to produce a signed quote and a reachable '
        + 'Intel PCS / AMD KDS endpoint to validate it against the manufacturer root of trust.',
    },

    /**
     * Inbound cloud security events (AWS GuardDuty via EventBridge, GCP Pub/Sub push).
     * Requires a shared secret so the endpoint is not an open threat-injection hole.
     */
    cloudEvents: {
      id: 'cloudEvents',
      label: 'Cloud Event Ingestion',
      configured: Boolean(process.env.CLOUD_EVENTS_SECRET),
      provider: null,
      requires: ['CLOUD_EVENTS_SECRET'],
      detail:
        'Accepts AWS GuardDuty Finding envelopes (via EventBridge API destination) and GCP '
        + 'Pub/Sub push messages. Requests must carry the shared secret in X-CloudSentinel-Token.',
    },

    /**
     * Device posture reported by an endpoint agent (scripts/device-posture-agent.mjs)
     * that reads the operating system's own security status. Requires a shared
     * secret so posture cannot be asserted by an arbitrary caller.
     */
    devicePosture: {
      id: 'devicePosture',
      label: 'Device Posture Agent',
      configured: Boolean(process.env.DEVICE_POSTURE_SECRET),
      provider: null,
      requires: ['DEVICE_POSTURE_SECRET'],
      detail:
        'Endpoint protection, disk encryption and patch level are reported by an agent on the '
        + 'signed-in device. Without it, sessions carry no device posture and earn no device trust.',
    },

    /**
     * Post-quantum cryptography. Computed locally by @noble/post-quantum, so it
     * needs no external service and is always available.
     */
    pqc: {
      id: 'pqc',
      label: 'Post-Quantum Cryptography',
      configured: true,
      provider: '@noble/post-quantum',
      requires: [],
      detail:
        'ML-KEM-768 (FIPS 203) and ML-DSA-65 (FIPS 204) executed in-process. Key sizes and '
        + 'timings reported by the API are measured from real operations.',
    },

    /** Outbound alert email. Ethereal test inbox is used when no SMTP host is set. */
    smtp: {
      id: 'smtp',
      label: 'Alert Email',
      configured: true,
      provider: process.env.SMTP_HOST ? process.env.SMTP_HOST : 'ethereal.email (test inbox)',
      requires: [],
      detail: process.env.SMTP_HOST
        ? 'Alerts are delivered through the configured SMTP host.'
        : 'No SMTP host configured; alerts are delivered to an Ethereal test inbox, not to real recipients.',
    },
  };
}

/** True when the named integration has real credentials behind it. */
export function isConfigured(name) {
  const status = getIntegrationStatus()[name];
  return Boolean(status && status.configured);
}
