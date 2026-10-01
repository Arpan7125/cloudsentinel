import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';
import { codeForStep, currentStep } from '../../lib/totp.js';

/**
 * Second factor and device posture: the two inputs that move a session's
 * identity and device trust off their unverified floor.
 */
describe('MFA and device posture', () => {
  let app;
  let secret;
  const password = process.env.ADMIN_PASSWORD;
  const POSTURE_SECRET = 'test-posture-secret';

  beforeAll(async () => {
    process.env.DEVICE_POSTURE_SECRET = POSTURE_SECRET;
    const container = await createContainer();
    app = createApp(container);
  });

  afterAll(() => {
    delete process.env.DEVICE_POSTURE_SECRET;
  });

  const login = (extra = {}) =>
    request(app).post('/api/v1/auth/login').send({ username: 'admin', password, ...extra });

  it('enrols TOTP only after a valid code is confirmed', async () => {
    const token = (await login()).body.data.token;
    const auth = { Authorization: `Bearer ${token}` };

    const setup = await request(app).post('/api/v1/auth/mfa/setup').set(auth);
    expect(setup.status).toBe(200);
    secret = setup.body.data.secret;
    expect(setup.body.data.otpauthUri).toContain(`secret=${secret}`);

    // Not enabled until confirmed.
    expect((await request(app).get('/api/v1/auth/mfa').set(auth)).body.data.enabled).toBe(false);

    const bad = await request(app).post('/api/v1/auth/mfa/enable').set(auth).send({ code: '000000' });
    expect(bad.status).toBe(400);

    const good = await request(app).post('/api/v1/auth/mfa/enable').set(auth)
      .send({ code: codeForStep(secret, currentStep()) });
    expect(good.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/mfa').set(auth)).body.data.enabled).toBe(true);
  });

  it('requires a fresh code at login and records MFA on the session', async () => {
    const noCode = await login();
    expect(noCode.status).toBe(401);
    expect(noCode.body.error.code).toBe('ERR_MFA_REQUIRED');

    // The current step was consumed by enrolment; the next one is still inside the window.
    const code = codeForStep(secret, currentStep() + 1);
    const ok = await login({ code });
    expect(ok.status).toBe(200);

    const replay = await login({ code });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('ERR_MFA_INVALID');

    const auth = { Authorization: `Bearer ${ok.body.data.token}` };
    const sessions = (await request(app).get('/api/v1/sessions').set(auth)).body.data;
    const newest = sessions[0];
    expect(newest.mfaStatus).toBe('verified');
    expect(newest.mfaMethod).toBe('TOTP');
    // Admin role penalty only; no MFA penalty.
    expect(newest.subScores.identity).toBe(90);
  });

  it('refuses posture reports without the shared secret', async () => {
    const res = await request(app).post('/api/v1/device-posture')
      .send({ username: 'admin', source: 'test', edrActive: true, diskEncrypted: true, osPatch: 'current' });
    expect(res.status).toBe(401);
  });

  it('applies a posture report to the user\'s sessions from the same machine', async () => {
    const res = await request(app).post('/api/v1/device-posture')
      .set('X-CloudSentinel-Token', POSTURE_SECRET)
      .send({ username: 'admin', source: 'test-agent', hostname: 'lab-pc', edrActive: true, diskEncrypted: true, osPatch: 'current' });
    expect(res.status).toBe(200);
    expect(res.body.data.sessionsUpdated).toBeGreaterThan(0);
    for (const s of res.body.data.sessions) {
      expect(s.deviceStatus).toBe('compliant');
      expect(s.subScores.device).toBe(100);
    }
  });

  it('marks a device non-compliant when disk encryption cannot be verified', async () => {
    const res = await request(app).post('/api/v1/device-posture')
      .set('X-CloudSentinel-Token', POSTURE_SECRET)
      .send({ username: 'admin', source: 'test-agent', edrActive: true, diskEncrypted: null, osPatch: 'current' });
    expect(res.status).toBe(200);
    for (const s of res.body.data.sessions) {
      expect(s.deviceStatus).toBe('non-compliant');
      expect(s.subScores.device).toBe(30);
    }
  });

  it('reports 404 for a user with no session on this machine', async () => {
    const res = await request(app).post('/api/v1/device-posture')
      .set('X-CloudSentinel-Token', POSTURE_SECRET)
      .send({ username: 'nobody', source: 'test-agent', edrActive: true, diskEncrypted: true, osPatch: 'current' });
    expect(res.status).toBe(404);
  });
});
