import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';
import { getDb } from '../../db.js';
import { codeForStep, currentStep, normalizeRecoveryCode } from '../../lib/totp.js';

/**
 * One-time recovery codes for accounts with TOTP: issued when two-factor is
 * turned on, each accepted once in place of an authenticator code.
 */
describe('2FA recovery codes', () => {
  let app;
  let secret;
  let codes;
  let step;
  // The session from the first sign-in stays valid for the whole file.
  let adminAuth;
  const password = process.env.ADMIN_PASSWORD;

  // Each TOTP step can be used once, and only steps within 30 s of now are
  // accepted, so the file uses just the enrolment step and the one after it.
  const nextTotp = () => codeForStep(secret, ++step);

  const login = (code) =>
    request(app).post('/api/v1/auth/login').send({ username: 'admin', password, ...(code ? { code } : {}) });

  beforeAll(async () => {
    app = createApp(await createContainer());
    const token = (await login()).body.data.token;
    const auth = { Authorization: `Bearer ${token}` };
    adminAuth = auth;
    secret = (await request(app).post('/api/v1/auth/mfa/setup').set(auth)).body.data.secret;
    step = currentStep();
    const enabled = await request(app).post('/api/v1/auth/mfa/enable').set(auth)
      .send({ code: codeForStep(secret, step) });
    expect(enabled.status).toBe(200);
    codes = enabled.body.data.recoveryCodes;
    expect(enabled.body.data.recoveryCodesRemaining).toBe(10);
  });


  it('issues ten distinct codes in an easy-to-type format', () => {
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
  });

  it('stores only keyed hashes, never the codes themselves', () => {
    const rows = getDb().prepare('SELECT code_hash FROM mfa_recovery_codes').all();
    expect(rows).toHaveLength(10);
    const stored = rows.map((r) => r.code_hash).join(' ');
    for (const c of codes) expect(stored).not.toContain(normalizeRecoveryCode(c));
  });

  it('signs in with a recovery code once, in any case and with or without the dash', async () => {
    const code = codes[0];
    const first = await login(code.toLowerCase().replace('-', ''));
    expect(first.status).toBe(200);

    const reused = await login(code);
    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('ERR_MFA_INVALID');

    const status = await request(app).get('/api/v1/auth/mfa').set(adminAuth);
    expect(status.body.data.recoveryCodesRemaining).toBe(9);
  });

  it('marks a recovery-code session as MFA verified and audits the use', async () => {
    const res = await login(codes[1]);
    const auth = { Authorization: `Bearer ${res.body.data.token}` };
    const sessions = (await request(app).get('/api/v1/sessions').set(auth)).body.data;
    expect(sessions[0].mfaStatus).toBe('verified');

    const audit = (await request(app).get('/api/v1/audit?action=MFA_RECOVERY_CODE_USED').set(auth)).body.data;
    const entries = audit.items ?? audit;
    expect(entries[0].meta.remaining).toBe(8);
  });

  it('rejects made-up codes and malformed input', async () => {
    expect((await login('AAAAA-AAAAA')).status).toBe(401);
    expect((await login('not-a-code!')).status).toBe(400);
  });

  it('replaces the whole set, after which the old codes stop working', async () => {
    const auth = adminAuth;
    const bad = await request(app).post('/api/v1/auth/mfa/recovery-codes').set(auth).send({ code: '000000' });
    expect(bad.status).toBe(400);

    const res = await request(app).post('/api/v1/auth/mfa/recovery-codes').set(auth).send({ code: nextTotp() });
    expect(res.status).toBe(200);
    expect(res.body.data.recoveryCodesRemaining).toBe(10);
    const fresh = res.body.data.recoveryCodes;
    expect(fresh.some((c) => codes.includes(c))).toBe(false);

    expect((await login(codes[5])).status).toBe(401);
    expect((await login(fresh[0])).status).toBe(200);
    codes = fresh.slice(1);
  });

  it('can turn two-factor off with a recovery code, which deletes the rest', async () => {
    const auth = adminAuth;
    const res = await request(app).post('/api/v1/auth/mfa/disable').set(auth).send({ code: codes[0] });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ enabled: false, method: null, recoveryCodesRemaining: 0 });
    expect(getDb().prepare('SELECT COUNT(*) AS n FROM mfa_recovery_codes').get().n).toBe(0);
    // Two-factor is off, so a password alone signs in again.
    expect((await login()).status).toBe(200);
  });
});
