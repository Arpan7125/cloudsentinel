import { describe, it, expect } from 'vitest';
import {
  base32Encode, base32Decode, codeForStep, verifyCode, generateSecret, sealSecret, openSecret, otpauthUri,
} from '../../lib/totp.js';

// RFC 6238 Appendix B uses the ASCII secret "12345678901234567890" with SHA-1.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP (RFC 6238)', () => {
  it('matches the RFC 6238 SHA-1 test vectors', () => {
    // 8-digit values from the RFC, at T = 59, 1111111109, 1234567890, 2000000000.
    const vectors = [[59, '94287082'], [1111111109, '07081804'], [1234567890, '89005924'], [2000000000, '69279037']];
    for (const [t, expected] of vectors) {
      expect(codeForStep(RFC_SECRET, Math.floor(t / 30), 8)).toBe(expected);
    }
  });

  it('round-trips base32', () => {
    const bytes = Buffer.from('any bytes \x00\xff here');
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
  });

  it('accepts the current code and one step of drift, rejects others', () => {
    const secret = generateSecret();
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30000);
    expect(verifyCode(secret, codeForStep(secret, step), { nowMs: now })).toBe(step);
    expect(verifyCode(secret, codeForStep(secret, step - 1), { nowMs: now })).toBe(step - 1);
    expect(verifyCode(secret, codeForStep(secret, step - 3), { nowMs: now })).toBeNull();
    expect(verifyCode(secret, 'abcdef', { nowMs: now })).toBeNull();
  });

  it('refuses a replayed code', () => {
    const secret = generateSecret();
    const now = 1_700_000_000_000;
    const step = Math.floor(now / 30000);
    const code = codeForStep(secret, step);
    expect(verifyCode(secret, code, { nowMs: now, lastStep: step })).toBeNull();
  });

  it('encrypts stored secrets', () => {
    const secret = generateSecret();
    const sealed = sealSecret(secret);
    expect(sealed).not.toContain(secret);
    expect(openSecret(sealed)).toBe(secret);
  });

  it('builds an otpauth URI authenticator apps accept', () => {
    const uri = otpauthUri('JBSWY3DPEHPK3PXP', 'admin');
    expect(uri).toMatch(/^otpauth:\/\/totp\/CloudSentinel%3Aadmin\?secret=JBSWY3DPEHPK3PXP&issuer=CloudSentinel/);
  });
});
