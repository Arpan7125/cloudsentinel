import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { generateKeyPairSync, sign } from 'crypto';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';
import { getDb } from '../../db.js';
import { codeForStep, currentStep } from '../../lib/totp.js';

/**
 * Sign in with Google, against a stand-in for Google's token and key
 * endpoints. ID tokens are signed with a key generated here, so the
 * signature, issuer, audience, nonce and email checks all run for real.
 */
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const KID = 'test-key';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256', use: 'sig' };

function idToken(claims, { key = privateKey, kid = KID } = {}) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg: 'RS256', kid, typ: 'JWT' });
  const body = enc({
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 300,
    iat: Math.floor(Date.now() / 1000),
    email_verified: true,
    ...claims,
  });
  const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url');
  return `${head}.${body}.${sig}`;
}

// What the fake Google returns for the next code exchange. Built per test
// from the nonce the app sent in its authorization URL.
let nextClaims;
let nextTokenOptions;
let lastTokenRequest;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});

function fakeGoogle(url, init) {
  const u = String(url);
  if (u === 'https://www.googleapis.com/oauth2/v3/certs') return json({ keys: [jwk] });
  if (u === 'https://oauth2.googleapis.com/token') {
    lastTokenRequest = new URLSearchParams(init.body);
    if (lastTokenRequest.get('code') !== 'good-code') return json({ error: 'invalid_grant' }, 400);
    return json({ id_token: idToken(nextClaims, nextTokenOptions), access_token: 'x' });
  }
  throw new Error(`Unexpected fetch to ${u}`);
}

describe('Sign in with Google', () => {
  let app;
  const password = process.env.ADMIN_PASSWORD;

  beforeAll(async () => {
    vi.stubGlobal('fetch', vi.fn(fakeGoogle));
    const container = await createContainer();
    app = createApp(container);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  });

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
    nextTokenOptions = undefined;
  });

  const passwordLogin = async (agent = request(app)) =>
    (await agent.post('/api/v1/auth/login').send({ username: 'admin', password })).body.data.token;

  /** Runs the redirect to Google and back. Returns the callback response. */
  async function roundTrip(agent, mode, claims, { token, code = 'good-code', tamperState = false } = {}) {
    const start = agent.post('/api/v1/auth/google/start').send({ mode });
    if (token) start.set('Authorization', `Bearer ${token}`);
    const res = await start;
    expect(res.status).toBe(200);
    const url = new URL(res.body.data.url);
    nextClaims = { nonce: url.searchParams.get('nonce'), ...claims };
    const state = tamperState ? 'not-the-state' : url.searchParams.get('state');
    return agent.get('/api/v1/auth/google/callback').query({ code, state });
  }

  it('reports itself as not configured and refuses to start without credentials', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    expect((await request(app).get('/api/v1/auth/google/config')).body.data.configured).toBe(false);
    const res = await request(app).post('/api/v1/auth/google/start').send({ mode: 'login' });
    expect(res.status).toBe(503);
  });

  it('builds a PKCE authorization request for the configured client', async () => {
    const res = await request(app).post('/api/v1/auth/google/start').send({ mode: 'login' });
    const url = new URL(res.body.data.url);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('openid email');
    expect(res.headers['set-cookie'].join(';')).toMatch(/cs-google-oauth=.*HttpOnly/i);
  });

  it('requires a signed-in user to link', async () => {
    const res = await request(app).post('/api/v1/auth/google/start').send({ mode: 'link' });
    expect(res.status).toBe(401);
  });

  it('refuses to sign in with a Google account that is not linked', async () => {
    const agent = request.agent(app);
    const res = await roundTrip(agent, 'login', { sub: 'google-123', email: 'admin@example.com' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login?google=not_linked');
  });

  it('links the signed-in user, then signs in with Google', async () => {
    const agent = request.agent(app);
    const token = await passwordLogin(agent);
    const link = await roundTrip(agent, 'link', { sub: 'google-123', email: 'admin@example.com' }, { token });
    expect(link.headers.location).toBe('/account?google=linked');
    // The PKCE verifier went to Google with the code.
    expect(lastTokenRequest.get('code_verifier')).toMatch(/^[\w-]{43}$/);

    const status = await agent.get('/api/v1/auth/google').set('Authorization', `Bearer ${token}`);
    expect(status.body.data).toEqual({ configured: true, linked: true, email: 'admin@example.com' });

    // A fresh browser signs in with that Google account.
    const browser = request.agent(app);
    const back = await roundTrip(browser, 'login', { sub: 'google-123', email: 'admin@example.com' });
    expect(back.headers.location).toBe('/login?google=continue');
    const done = await browser.post('/api/v1/auth/google/complete').send({});
    expect(done.status).toBe(200);
    expect(done.body.data.user).toEqual({ username: 'admin', role: 'Admin' });
    const me = await browser.get('/api/v1/auth/mfa').set('Authorization', `Bearer ${done.body.data.token}`);
    expect(me.status).toBe(200);

    // The pending sign-in is single use.
    const again = await browser.post('/api/v1/auth/google/complete').send({});
    expect(again.status).toBe(401);
  });

  it('rejects a callback whose state does not match', async () => {
    const res = await roundTrip(request.agent(app), 'login', { sub: 'google-123' }, { tamperState: true });
    expect(res.headers.location).toBe('/login?google=failed');
  });

  it('rejects a callback that arrives without the flow cookie', async () => {
    const res = await request(app).get('/api/v1/auth/google/callback').query({ code: 'good-code', state: 'x' });
    expect(res.headers.location).toBe('/login?google=expired');
  });

  it('rejects ID tokens with the wrong audience, nonce or signature, or an unverified email', async () => {
    const cases = [
      [{ aud: 'someone-else' }, 'failed'],
      [{ nonce: 'replayed' }, 'failed'],
      [{ email_verified: false }, 'email_unverified'],
    ];
    for (const [claims, result] of cases) {
      const agent = request.agent(app);
      const start = await agent.post('/api/v1/auth/google/start').send({ mode: 'login' });
      const url = new URL(start.body.data.url);
      nextClaims = { nonce: url.searchParams.get('nonce'), sub: 'google-123', ...claims };
      const res = await agent.get('/api/v1/auth/google/callback').query({ code: 'good-code', state: url.searchParams.get('state') });
      expect(res.headers.location, JSON.stringify(claims)).toBe(`/login?google=${result}`);
    }

    const forged = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    nextTokenOptions = { key: forged };
    const res = await roundTrip(request.agent(app), 'login', { sub: 'google-123' });
    expect(res.headers.location).toBe('/login?google=failed');
  });

  it('will not link one Google account to two users', async () => {
    getDb().prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?,?,?,?)')
      .run('analyst', 'analyst@example.com', 'x', 'Analyst');
    const analyst = getDb().prepare('SELECT id FROM users WHERE username=?').get('analyst');
    const { GoogleAuthService } = await import('../../services/GoogleAuthService.js');
    const service = new GoogleAuthService(getDb(), { log() {} });
    expect(() => service.link(analyst.id, { sub: 'google-123', email: 'admin@example.com' }, {}))
      .toThrow(/already linked/);
  });

  it('unlinks, after which Google sign-in is refused', async () => {
    const token = await passwordLogin();
    const res = await request(app).delete('/api/v1/auth/google').set('Authorization', `Bearer ${token}`);
    expect(res.body.data.linked).toBe(false);
    const back = await roundTrip(request.agent(app), 'login', { sub: 'google-123' });
    expect(back.headers.location).toBe('/login?google=not_linked');
  });

  it('still asks for the TOTP code when the account has two-factor on', async () => {
    const agent = request.agent(app);
    const token = await passwordLogin(agent);
    const auth = { Authorization: `Bearer ${token}` };
    await roundTrip(agent, 'link', { sub: 'google-123', email: 'admin@example.com' }, { token });
    const secret = (await request(app).post('/api/v1/auth/mfa/setup').set(auth)).body.data.secret;
    const step = currentStep();
    await request(app).post('/api/v1/auth/mfa/enable').set(auth).send({ code: codeForStep(secret, step) });

    const browser = request.agent(app);
    await roundTrip(browser, 'login', { sub: 'google-123' });
    const first = await browser.post('/api/v1/auth/google/complete').send({});
    expect(first.body.error.code).toBe('ERR_MFA_REQUIRED');
    const wrong = await browser.post('/api/v1/auth/google/complete').send({ code: '000000' });
    expect(wrong.body.error.code).toBe('ERR_MFA_INVALID');
    // The enabling code's step is spent; the next step's code is accepted.
    const ok = await browser.post('/api/v1/auth/google/complete').send({ code: codeForStep(secret, step + 1) });
    expect(ok.status).toBe(200);
  });
});
