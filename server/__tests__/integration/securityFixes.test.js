import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createServer } from 'http';
import WebSocket from 'ws';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';
import { initWebSocket, WS_PROTOCOL } from '../../websocket.js';
import { Events } from '../../eventBus.js';
import { signToken } from '../../middleware/auth.js';

/**
 * Regression tests for the issues found in the October 2026 verification run:
 * an unauthenticated event stream, refresh tokens accepted as access tokens,
 * resolved_at never set, missing role checks, duplicate compliance controls.
 */
describe('Security fixes', () => {
  let container;
  let app;
  let server;
  let port;
  const password = () => process.env.ADMIN_PASSWORD;
  const testThreat = (title) => ({
    title, description: 'x', severity: 'low', status: 'active', sourceIp: null, destinationIp: null,
    protocol: null, category: 'test', mitreTactic: null, riskScore: null, lat: null, lng: null,
    region: null, country: null, source: 'test', affectedResources: [],
  });

  const login = (username = 'admin', pw = password()) =>
    request(app).post('/api/v1/auth/login').send({ username, password: pw });
  const refreshCookieOf = (res) => res.headers['set-cookie'].find((c) => c.startsWith('cs-refresh-token=')).split(';')[0];
  const refreshTokenOf = (res) => refreshCookieOf(res).slice('cs-refresh-token='.length);

  /** Opens the event stream; resolves with the first message, or rejects with the HTTP status. */
  const openStream = (token) => new Promise((resolve, reject) => {
    const protocols = token ? [WS_PROTOCOL, `bearer.${token}`] : [WS_PROTOCOL];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, protocols);
    ws.once('message', (m) => resolve({ ws, first: JSON.parse(m.toString()) }));
    ws.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.once('error', reject);
  });

  beforeAll(async () => {
    container = await createContainer();
    app = createApp(container);
    server = createServer(app);
    initWebSocket(server, container);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    port = server.address().port;

    // A read-only account for the role checks.
    container.db.prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?,?,?,?)')
      .run('viewer', 'viewer@cloudsentinel.local', bcrypt.hashSync('viewer-test-passphrase', 4), 'Viewer');
  });

  afterAll(async () => {
    await new Promise((r) => server.close(r));
  });

  describe('token types', () => {
    it('rejects a refresh token used as a Bearer access token', async () => {
      const res = await login();
      const refresh = refreshTokenOf(res);
      const viaRefresh = await request(app).get('/api/v1/threats').set('Authorization', `Bearer ${refresh}`);
      expect(viaRefresh.status).toBe(401);
      // The real access token still works.
      const viaAccess = await request(app).get('/api/v1/threats').set('Authorization', `Bearer ${res.body.data.token}`);
      expect(viaAccess.status).toBe(200);
    });

    it('rejects an access token presented as the refresh cookie', async () => {
      const res = await login();
      const refreshed = await request(app).post('/api/v1/auth/refresh')
        .set('Cookie', `cs-refresh-token=${res.body.data.token}`);
      expect(refreshed.status).toBe(401);
    });

    it('still refreshes with the real cookie, and rejects it after logout', async () => {
      const res = await login();
      const cookie = refreshCookieOf(res);
      expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(200);
      expect((await request(app).post('/api/v1/auth/logout').set('Cookie', cookie)).status).toBe(200);
      expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
    });

    it('rejects a correctly signed token that has no type claim (issued before this fix)', async () => {
      const untyped = jwt.sign(
        { id: 'x', username: 'admin', role: 'Admin', sid: 'x' },
        process.env.JWT_SECRET,
        { expiresIn: '15m', issuer: 'cloudsentinel' }
      );
      expect((await request(app).get('/api/v1/threats').set('Authorization', `Bearer ${untyped}`)).status).toBe(401);
    });

    it('refuses to sign tokens when JWT_SECRET is unset', () => {
      const saved = process.env.JWT_SECRET;
      delete process.env.JWT_SECRET;
      try {
        expect(() => signToken({ id: 'x' })).toThrow(/JWT_SECRET/);
      } finally {
        process.env.JWT_SECRET = saved;
      }
    });
  });

  describe('event stream authentication', () => {
    it('rejects a connection with no token', async () => {
      await expect(openStream(null)).rejects.toThrow('HTTP 401');
    });

    it('rejects a connection with a refresh token', async () => {
      const res = await login();
      await expect(openStream(refreshTokenOf(res))).rejects.toThrow('HTTP 401');
    });

    it('rejects a connection with a forged token', async () => {
      await expect(openStream('not.a.jwt')).rejects.toThrow('HTTP 401');
    });

    it('accepts a valid access token and does not disclose the alert recipient', async () => {
      const res = await login();
      const { ws, first } = await openStream(res.body.data.token);
      expect(first.type).toBe('SYSTEM_INFO');
      expect(first.payload).not.toHaveProperty('recipientEmail');
      expect(ws.protocol).toBe(WS_PROTOCOL);
      ws.close();
    });

    it('closes the stream once the session ends', async () => {
      const res = await login();
      const { ws } = await openStream(res.body.data.token);
      const closed = new Promise((r) => ws.once('close', (code) => r(code)));

      await request(app).post('/api/v1/auth/logout').set('Authorization', `Bearer ${res.body.data.token}`);
      container.eventBus.emit(Events.TRUST_SCORE_CHANGE, { username: 'admin', newScore: 50 });

      expect(await closed).toBe(4401);
    });
  });

  describe('threat resolution', () => {
    it('sets resolved_at when resolved and clears it when reopened', async () => {
      const token = (await login()).body.data.token;
      const threat = container.services.threats.create(
        testThreat('resolved_at check'),
        { actor: 'test' }
      );
      expect(threat.resolvedAt).toBeNull();

      const res = await request(app).post(`/api/v1/threats/${threat.id}/resolve`).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('resolved');
      expect(Number.isNaN(Date.parse(res.body.data.resolvedAt))).toBe(false);

      const reopened = container.services.threats.updateStatus(threat.id, 'active', { actor: 'test' });
      expect(reopened.resolvedAt).toBeNull();
    });
  });

  describe('role checks', () => {
    it('stops a Viewer from resolving threats or toggling policies', async () => {
      const admin = (await login()).body.data.token;
      const viewer = (await login('viewer', 'viewer-test-passphrase')).body.data.token;
      expect(viewer).toBeTruthy();

      const threat = container.services.threats.create(
        testThreat('role check'),
        { actor: 'test' }
      );
      const policy = await request(app).post('/api/v1/policies').set('Authorization', `Bearer ${admin}`)
        .send({ name: 'Role check', description: 'x', type: 'network' });

      expect((await request(app).post(`/api/v1/threats/${threat.id}/resolve`).set('Authorization', `Bearer ${viewer}`)).status).toBe(403);
      expect((await request(app).patch(`/api/v1/policies/${policy.body.data.id}/status`).set('Authorization', `Bearer ${viewer}`)
        .send({ status: 'disabled' })).status).toBe(403);
      expect((await request(app).patch(`/api/v1/policies/${policy.body.data.id}/status`).set('Authorization', `Bearer ${admin}`)
        .send({ status: 'disabled' })).status).toBe(200);
    });
  });

  describe('compliance controls', () => {
    it('rejects a second record of the same control ID in a framework', async () => {
      const token = (await login()).body.data.token;
      const body = { framework: 'iso27001', controlId: 'A.5.15', controlName: 'Access control', category: 'Organisational', status: 'partial', score: 50 };
      expect((await request(app).post('/api/v1/compliance').set('Authorization', `Bearer ${token}`).send(body)).status).toBe(201);

      const dup = await request(app).post('/api/v1/compliance').set('Authorization', `Bearer ${token}`)
        .send({ ...body, controlId: 'a.5.15' });
      expect(dup.status).toBe(409);

      // The same ID in another framework is a different control.
      expect((await request(app).post('/api/v1/compliance').set('Authorization', `Bearer ${token}`)
        .send({ ...body, framework: 'soc2' })).status).toBe(201);
    });
  });
  describe('Endpoint access found open in the November 2026 review', () => {
    it('lets only Admins and Analysts run the PQC handshake', async () => {
      const viewer = (await login('viewer', 'viewer-test-passphrase')).body.data.token;
      const res = await request(app).post('/api/v1/pqc/handshake')
        .set('Authorization', `Bearer ${viewer}`).send({ message: 'hi' });
      expect(res.status).toBe(403);

      const admin = (await login()).body.data.token;
      const ok = await request(app).post('/api/v1/pqc/handshake')
        .set('Authorization', `Bearer ${admin}`).send({ message: 'hi' });
      expect(ok.status).toBe(200);
      expect(ok.headers['ratelimit-limit'] ?? ok.headers['ratelimit-policy']).toBeTruthy();
    });

    it('requires sign-in to read the device posture integration status', async () => {
      expect((await request(app).get('/api/v1/device-posture/status')).status).toBe(401);
      const admin = (await login()).body.data.token;
      expect((await request(app).get('/api/v1/device-posture/status').set('Authorization', `Bearer ${admin}`)).status).toBe(200);
    });
  });
});
