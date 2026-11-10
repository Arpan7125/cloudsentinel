import { describe, it, expect } from 'vitest';
import { PqcEngine } from '../../engines/pqcEngine.js';

/**
 * These exercise the real primitives. The previous version of this file
 * declared its own arithmetic helper inline and asserted against that, so it
 * passed without ever importing anything from the engine.
 */
describe('PqcEngine', () => {
  const engine = new PqcEngine({}, { emit: () => {} });

  describe('ML-KEM-768 key encapsulation', () => {
    const result = engine.runKeyEncapsulation();

    it('derives the same shared secret on both sides', () => {
      expect(result.secretsMatch).toBe(true);
    });

    it('produces the key and ciphertext sizes FIPS 203 specifies for ML-KEM-768', () => {
      expect(result.sizesBytes).toEqual({
        publicKey: 1184,
        secretKey: 2400,
        cipherText: 1088,
        sharedSecret: 32,
      });
    });

    it('reports measured, non-zero timings', () => {
      expect(result.timingsMs.keygen).toBeGreaterThan(0);
      expect(result.timingsMs.encapsulate).toBeGreaterThan(0);
      expect(result.timingsMs.decapsulate).toBeGreaterThan(0);
    });

    it('generates a fresh keypair per run', () => {
      const second = engine.runKeyEncapsulation();
      expect(second.sharedSecretPrefix).not.toBe(result.sharedSecretPrefix);
    });
  });

  describe('ML-DSA-65 signatures', () => {
    const result = engine.runSignature('unit test payload');

    it('verifies a signature over the message it signed', () => {
      expect(result.signatureValid).toBe(true);
    });

    it('rejects the same signature against a modified message', () => {
      expect(result.tamperedRejected).toBe(true);
    });

    it('produces the key size FIPS 204 specifies for ML-DSA-65', () => {
      expect(result.sizesBytes.publicKey).toBe(1952);
      expect(result.sizesBytes.secretKey).toBe(4032);
      expect(result.sizesBytes.signature).toBeGreaterThan(3000);
    });
  });

  describe('runHandshake', () => {
    it('reports ok only when every check passed', () => {
      const result = engine.runHandshake('handshake payload');
      expect(result.ok).toBe(true);
      expect(result.transcript.some((l) => l.level === 'error')).toBe(false);
    });

    it('builds a transcript from the measurements, not from fixed text', () => {
      const result = engine.runHandshake('handshake payload');
      const keygenLine = result.transcript.find((l) => l.text.includes('ML-KEM-768 keygen'));
      expect(keygenLine.text).toContain(`${result.kem.sizesBytes.publicKey} B`);
      expect(keygenLine.text).toContain(`${result.kem.timingsMs.keygen} ms`);
    });

    it('counts the signed message in UTF-8 bytes, not characters', () => {
      const result = engine.runHandshake('é');
      expect(result.transcript.some((l) => l.text.includes('over 2-byte message'))).toBe(true);
    });
  });
});
