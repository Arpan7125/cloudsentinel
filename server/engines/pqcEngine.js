import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { randomBytes, timingSafeEqual } from 'crypto';
import { logger } from '../middleware/logger.js';

/**
 * Post-quantum cryptography engine.
 *
 * Every number this module reports is measured from a real operation performed
 * in-process by @noble/post-quantum:
 *   - ML-KEM-768  (NIST FIPS 203) for key encapsulation
 *   - ML-DSA-65   (NIST FIPS 204) for digital signatures
 *
 * There is no simulation path. If an operation fails, the failure is reported;
 * nothing substitutes a plausible success.
 */

const ALGORITHMS = {
  'ML-KEM-768': {
    id: 'ML-KEM-768',
    name: 'ML-KEM-768 (Kyber)',
    standard: 'NIST FIPS 203',
    type: 'kem',
    securityCategory: 3,
    library: '@noble/post-quantum',
  },
  'ML-DSA-65': {
    id: 'ML-DSA-65',
    name: 'ML-DSA-65 (Dilithium)',
    standard: 'NIST FIPS 204',
    type: 'signature',
    securityCategory: 3,
    library: '@noble/post-quantum',
  },
};

/** Wall-clock duration of `fn`, in milliseconds, to three decimal places. */
function timed(fn) {
  const start = process.hrtime.bigint();
  const value = fn();
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  return { value, ms: Math.round(ms * 1000) / 1000 };
}

function buffersEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export class PqcEngine {
  constructor(repos, eventBus) {
    this.repos = repos;
    this.eventBus = eventBus;
  }

  /**
   * No background timer. The previous implementation ticked every two minutes
   * incrementing a migration percentage by `Math.random()`, which measured
   * nothing. PQC work now happens only when a real operation is requested.
   */
  start() {
    logger.info('[PQC Engine] ML-KEM-768 / ML-DSA-65 available via @noble/post-quantum.');
  }

  stop() {}

  /** Static descriptions of the algorithms this build can actually execute. */
  getAlgorithms() {
    return Object.values(ALGORITHMS);
  }

  /**
   * Runs a real ML-KEM-768 key encapsulation.
   *
   * Generates a keypair, encapsulates a shared secret against the public key,
   * decapsulates it with the secret key, and compares the two secrets in
   * constant time. `secretsMatch` is the actual comparison result.
   */
  runKeyEncapsulation() {
    const keygen = timed(() => ml_kem768.keygen());
    const { publicKey, secretKey } = keygen.value;

    const encap = timed(() => ml_kem768.encapsulate(publicKey));
    const { cipherText, sharedSecret } = encap.value;

    const decap = timed(() => ml_kem768.decapsulate(cipherText, secretKey));
    const recoveredSecret = decap.value;

    const secretsMatch = buffersEqual(sharedSecret, recoveredSecret);

    return {
      algorithm: ALGORITHMS['ML-KEM-768'],
      secretsMatch,
      sizesBytes: {
        publicKey: publicKey.length,
        secretKey: secretKey.length,
        cipherText: cipherText.length,
        sharedSecret: sharedSecret.length,
      },
      timingsMs: {
        keygen: keygen.ms,
        encapsulate: encap.ms,
        decapsulate: decap.ms,
        total: Math.round((keygen.ms + encap.ms + decap.ms) * 1000) / 1000,
      },
      // First 16 hex chars of the derived secret, so the UI can show that two
      // independently derived secrets agree without exposing the whole value.
      sharedSecretPrefix: Buffer.from(sharedSecret).toString('hex').slice(0, 16),
      executedAt: new Date().toISOString(),
    };
  }

  /**
   * Runs a real ML-DSA-65 sign/verify, plus a negative control: the same
   * signature is verified against a modified message and must fail.
   */
  runSignature(message = 'CloudSentinel attestation payload') {
    const messageBytes = new TextEncoder().encode(message);

    const keygen = timed(() => ml_dsa65.keygen(randomBytes(32)));
    const { publicKey, secretKey } = keygen.value;

    const signing = timed(() => ml_dsa65.sign(messageBytes, secretKey));
    const signature = signing.value;

    const verification = timed(() => ml_dsa65.verify(signature, messageBytes, publicKey));
    const signatureValid = verification.value;

    // Negative control: flip one byte of the message; verification must fail.
    const tampered = Uint8Array.from(messageBytes);
    tampered[0] = tampered[0] ^ 0xff;
    const tamperedRejected = ml_dsa65.verify(signature, tampered, publicKey) === false;

    return {
      algorithm: ALGORITHMS['ML-DSA-65'],
      message,
      messageBytes: messageBytes.length,
      signatureValid,
      tamperedRejected,
      sizesBytes: {
        publicKey: publicKey.length,
        secretKey: secretKey.length,
        signature: signature.length,
      },
      timingsMs: {
        keygen: keygen.ms,
        sign: signing.ms,
        verify: verification.ms,
        total: Math.round((keygen.ms + signing.ms + verification.ms) * 1000) / 1000,
      },
      executedAt: new Date().toISOString(),
    };
  }

  /**
   * Executes both primitives and returns a transcript the UI renders line by
   * line. Each entry carries the measurement that produced it — the console
   * shows results, it does not narrate a script.
   */
  runHandshake(message) {
    const kem = this.runKeyEncapsulation();
    const signature = this.runSignature(message);
    const ok = kem.secretsMatch && signature.signatureValid && signature.tamperedRejected;

    const transcript = [
      { level: 'info', text: `ML-KEM-768 keygen — public key ${kem.sizesBytes.publicKey} B, secret key ${kem.sizesBytes.secretKey} B (${kem.timingsMs.keygen} ms)` },
      { level: 'info', text: `ML-KEM-768 encapsulate — ciphertext ${kem.sizesBytes.cipherText} B (${kem.timingsMs.encapsulate} ms)` },
      { level: 'info', text: `ML-KEM-768 decapsulate — shared secret ${kem.sizesBytes.sharedSecret} B (${kem.timingsMs.decapsulate} ms)` },
      {
        level: kem.secretsMatch ? 'success' : 'error',
        text: kem.secretsMatch
          ? `Shared secrets agree (constant-time compare) — prefix ${kem.sharedSecretPrefix}…`
          : 'Shared secrets DIFFER — key encapsulation failed',
      },
      { level: 'info', text: `ML-DSA-65 keygen — public key ${signature.sizesBytes.publicKey} B (${signature.timingsMs.keygen} ms)` },
      { level: 'info', text: `ML-DSA-65 sign — signature ${signature.sizesBytes.signature} B (${signature.timingsMs.sign} ms)` },
      {
        level: signature.signatureValid ? 'success' : 'error',
        text: signature.signatureValid
          ? `Signature verified over ${signature.messageBytes}-byte message (${signature.timingsMs.verify} ms)`
          : 'Signature verification FAILED',
      },
      {
        level: signature.tamperedRejected ? 'success' : 'error',
        text: signature.tamperedRejected
          ? 'Negative control: tampered message rejected as expected'
          : 'Negative control FAILED — tampered message was accepted',
      },
    ];

    if (ok) {
      logger.info(`[PQC Engine] ML-KEM-768 + ML-DSA-65 completed in ${kem.timingsMs.total + signature.timingsMs.total} ms.`);
    } else {
      logger.error('[PQC Engine] A post-quantum primitive failed verification.');
    }

    return { ok, kem, signature, transcript, executedAt: new Date().toISOString() };
  }
}
