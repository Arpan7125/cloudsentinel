import { createHmac, createHash, createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'crypto';

/**
 * Time-based one-time passwords, RFC 6238 (HMAC-SHA1, 6 digits, 30-second
 * steps) — the scheme Google Authenticator, Microsoft Authenticator, Authy and
 * 1Password implement. Built on node:crypto so the verification path has no
 * third-party dependency.
 */

const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new 160-bit secret, base32-encoded (the RFC 4226 recommended length). */
export function generateSecret() {
  return base32Encode(randomBytes(20));
}

export function currentStep(nowMs = Date.now()) {
  return Math.floor(nowMs / 1000 / STEP_SECONDS);
}

/** HOTP value (RFC 4226) for one counter step. */
export function codeForStep(secretBase32, step, digits = DIGITS) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(secretBase32)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24)
    | (hmac[offset + 1] << 16)
    | (hmac[offset + 2] << 8)
    | hmac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/**
 * Checks a code against the current step and one step either side (clock
 * drift). Returns the matching step, or null. A step at or before `lastStep`
 * is refused, so a code that has already been used cannot be replayed.
 */
export function verifyCode(secretBase32, code, { lastStep = null, nowMs = Date.now(), window = 1 } = {}) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const now = currentStep(nowMs);
  for (let delta = -window; delta <= window; delta++) {
    const step = now + delta;
    if (lastStep !== null && step <= lastStep) continue;
    const expected = Buffer.from(codeForStep(secretBase32, step));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
  return null;
}

/** otpauth:// URI that authenticator apps import (by QR code or by pasting). */
export function otpauthUri(secretBase32, accountName, issuer = 'CloudSentinel') {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params}`;
}

// ---------------------------------------------------------------------------
// At-rest protection for stored secrets
// ---------------------------------------------------------------------------

/**
 * TOTP secrets are stored AES-256-GCM encrypted under a key derived from
 * JWT_SECRET, so a copy of the database file alone does not yield working
 * second factors.
 */
function storageKey() {
  const base = process.env.JWT_SECRET;
  if (!base) throw new Error('JWT_SECRET is not set');
  return createHash('sha256').update(`cloudsentinel:totp:${base}`).digest();
}

export function sealSecret(secretBase32) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', storageKey(), iv);
  const data = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function openSecret(sealed) {
  const [version, iv, tag, data] = String(sealed).split(':');
  if (version !== 'v1') throw new Error('Unknown secret format');
  const decipher = createDecipheriv('aes-256-gcm', storageKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

// ---- Recovery codes ----

/** No 0/O, 1/I/L: codes are read off paper and typed by hand. */
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const RECOVERY_CODE_COUNT = 10;

/** A one-time recovery code like "K7QM2-XR4TD" (10 characters, about 49 bits). */
export function generateRecoveryCode() {
  const bytes = randomBytes(10);
  let out = '';
  for (let i = 0; i < 10; i++) {
    // Redraw bytes >= 248 (31 x 8) so every character is equally likely.
    let b = bytes[i];
    while (b >= 248) b = randomBytes(1)[0];
    out += RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length];
  }
  return `${out.slice(0, 5)}-${out.slice(5)}`;
}

/** Canonical form for comparison: upper case, no spaces or dashes. */
export function normalizeRecoveryCode(input) {
  return String(input).toUpperCase().replace(/[\s-]/g, '');
}

/**
 * Keyed hash of a recovery code. Keyed (like the TOTP secret's encryption) by
 * JWT_SECRET, so the database file alone does not allow offline guessing.
 */
export function hashRecoveryCode(input) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  const key = createHash('sha256').update(`cloudsentinel:recovery:${process.env.JWT_SECRET}`).digest();
  return createHmac('sha256', key).update(normalizeRecoveryCode(input)).digest('hex');
}
