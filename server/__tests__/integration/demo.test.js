import { parseCloudEvent } from '../../routes/events.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createServer } from 'http';
import { connect as connectSocket } from 'net';
import WebSocket from 'ws';
import { DemoSandboxes } from '../../demo/DemoSandboxes.js';
import { createDemoApp } from '../../demo/app.js';
import { initWebSocket, WS_PROTOCOL } from '../../websocket.js';

const open = { requestsPerMinute: 10_000, startsPerMinute: 1000 };

function build({ limits, appLimits = open, trustProxy } = {}) {
  const sandboxes = new DemoSandboxes({ limits, trustProxy });
  const app = createDemoApp(sandboxes, { limits: appLimits, trustProxy });
  return { sandboxes, app };
}

async function start(app, ip) {
  const req = request(app).post('/api/v1/demo/start');
  if (ip) req.set('X-Forwarded-For', ip);
  const res = await req;
  return {
    res,
    auth: { Authorization: `Bearer ${res.body.data?.token}` },
    cookie: res.headers['set-cookie']?.[0].split(';')[0],
  };
}

describe('Public demo', () => {
  let demo;
  beforeEach(() => { demo = build({ limits: { maxPerAddress: 100 } }); });

  it('says it is a demo', async () => {
    const res = await request(demo.app).get('/api/v1/demo/status');
    expect(res.body.data).toEqual({ enabled: true, idleMinutes: 30 });
  });

  it('starts a copy with labelled sample data and scores computed from it', async () => {
    const { res, auth } = await start(demo.app);
    expect(res.status).toBe(201);

    const threats = (await request(demo.app).get('/api/v1/threats').set(auth)).body.data;
    expect(threats.length).toBeGreaterThan(4);
    for (const t of threats) expect(t.title).toMatch(/^\[SAMPLE\] /);

    const sessions = (await request(demo.app).get('/api/v1/sessions').set(auth)).body.data;
    const zta = demo.sandboxes.get(demo.sandboxes.bySession.keys().next().value).container.engines.zta;
    for (const s of sessions) expect(s.trustScore).toBe(zta.evaluateTrust(s).total);
    expect(sessions.find((s) => s.username === 'dana.sample').subScores.behavior).toBe(0);

    const findings = (await request(demo.app).get('/api/v1/predictions').set(auth)).body.data;
    expect(findings).toHaveLength(1);
  });

  it('filters the audit trail by any part of an action, as the page displays it', async () => {
    const { auth } = await start(demo.app);
    const search = async (query) => (await request(demo.app).get('/api/v1/audit').query(query).set(auth)).body.data;

    const found = await search({ action: 'demo data' });
    expect(found.items.map((i) => i.action)).toEqual(['DEMO_DATA_LOADED']);
    expect(found.total).toBe(1);
    expect((await search({ actor: 'SAMPLE-DATA' })).total).toBeGreaterThan(1);
    expect((await search({ action: '%' })).total).toBe(0);
  });

  it('opens the activity feed with findings, not with how the sample data was made', async () => {
    const { auth } = await start(demo.app);
    const feed = (await request(demo.app).get('/api/v1/overview/activity').set(auth)).body.data;
    expect(feed.length).toBeGreaterThan(0);
    expect(feed.every((e) => !e.message.includes('sample-data'))).toBe(true);
  });

  it('lets a finding be reviewed, which gives an agreement rate', async () => {
    const { auth } = await start(demo.app);
    const [finding] = (await request(demo.app).get('/api/v1/predictions').set(auth)).body.data;
    const review = (outcome, id = finding.id) =>
      request(demo.app).post(`/api/v1/predictions/${id}/outcome`).set(auth).send({ outcome });
    const tally = async () => (await request(demo.app).get('/api/v1/predictions/outcomes').set(auth)).body.data;

    expect((await tally()).agreementRate).toBeNull();
    expect((await review('Matched')).body.data.actualOutcome).toBe('Matched');
    expect((await tally()).agreementRate).toBe(100);
    expect((await review('Maybe')).status).toBe(400);
    expect((await review('Matched', 'missing')).status).toBe(404);
  });

  it('never invents an attestation result', async () => {
    const { auth } = await start(demo.app);
    const stats = (await request(demo.app).get('/api/v1/overview/stats').set(auth)).body.data;
    expect(stats.attestationHealth).toBeNull();
  });

  it('keeps visitors apart', async () => {
    const a = await start(demo.app);
    const b = await start(demo.app);
    const created = await request(demo.app).post('/api/v1/policies').set(a.auth)
      .send({ name: 'Only for A', description: 'x', type: 'identity' });
    expect(created.status).toBe(201);

    const names = async (auth) => (await request(demo.app).get('/api/v1/policies').set(auth)).body.data.map((p) => p.name);
    expect(await names(a.auth)).toContain('Only for A');
    expect(await names(b.auth)).not.toContain('Only for A');

    const sessionsB = (await request(demo.app).get('/api/v1/sessions').set(b.auth)).body.data;
    expect(sessionsB.filter((s) => s.username === 'demo')).toHaveLength(1);
    const own = sessionsB.find((s) => s.username === 'demo');
    const revoke = await request(demo.app).post(`/api/v1/sessions/${own.id}/revoke`).set(a.auth);
    expect(revoke.status).toBe(404);
  });

  it('turns off account settings, passwords and alert email', async () => {
    const { auth } = await start(demo.app);
    for (const path of ['auth/login', 'auth/password', 'auth/mfa/setup', 'auth/mfa/enable', 'auth/google/start', 'config']) {
      const res = await request(demo.app).post(`/api/v1/${path}`).set(auth).send({ email: 'someone@example.com' });
      expect(res.status, path).toBe(403);
      expect(res.body.error.code).toBe('ERR_DEMO_DISABLED');
    }
  });

  it('adds sample findings through the real parser, up to a limit', async () => {
    const { auth } = await start(demo.app);
    const count = async () => (await request(demo.app).get('/api/v1/threats').set(auth)).body.data.length;
    const before = await count();
    expect((await request(demo.app).post('/api/v1/demo/event').set(auth)).status).toBe(201);
    expect(await count()).toBe(before + 1);

    for (let i = 1; i < 25; i++) await request(demo.app).post('/api/v1/demo/event').set(auth);
    expect((await request(demo.app).post('/api/v1/demo/event').set(auth)).status).toBe(429);
    expect((await request(demo.app).post('/api/v1/demo/event')).status).toBe(401);
  });

  it('refreshes the access token from the cookie and discards the copy at sign-out', async () => {
    const { auth, cookie } = await start(demo.app);
    const refreshed = await request(demo.app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(refreshed.status).toBe(200);

    expect((await request(demo.app).post('/api/v1/auth/logout').set(auth).set('Cookie', cookie)).status).toBe(200);
    expect(demo.sandboxes.bySession.size).toBe(0);
    expect((await request(demo.app).get('/api/v1/threats').set(auth)).status).toBe(401);
    expect((await request(demo.app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
  });

  it('discards a copy that has been idle too long', async () => {
    const { auth } = await start(demo.app);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 31 * 60 * 1000);
      demo.sandboxes.sweep();
      expect(demo.sandboxes.bySession.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
    expect((await request(demo.app).get('/api/v1/threats').set(auth)).status).toBe(401);
  });

  it('limits copies per address, replacing only idle ones', async () => {
    const { app, sandboxes } = build({ limits: { maxPerAddress: 2, maxSandboxes: 3 }, trustProxy: 1 });
    const first = await start(app, '192.0.2.1');
    await start(app, '192.0.2.1');
    expect((await start(app, '192.0.2.1')).res.status).toBe(503);
    expect((await request(app).get('/api/v1/threats').set(first.auth)).status).toBe(200);

    await start(app, '192.0.2.2');
    expect((await start(app, '192.0.2.3')).res.status).toBe(503);

    sandboxes.bySession.values().next().value.lastUsedAt -= 3 * 60 * 1000;
    expect((await start(app, '192.0.2.1')).res.status).toBe(201);
    expect((await request(app).get('/api/v1/threats').set(first.auth)).status).toBe(401);
    expect(sandboxes.bySession.size).toBe(3);
  });

  it('counts a block of IPv6 addresses as one', async () => {
    const { app } = build({ limits: { maxPerAddress: 1 }, trustProxy: 1 });
    expect((await start(app, '2001:db8::1')).res.status).toBe(201);
    expect((await start(app, '2001:db8::2')).res.status).toBe(503);
    expect((await start(app, '2001:db8:ffff::1')).res.status).toBe(201);
  });

  it('refuses large bodies and limits token refreshes', async () => {
    const { auth, cookie } = await start(demo.app);
    const large = await request(demo.app).post('/api/v1/policies').set(auth)
      .send({ name: 'Large', description: 'x', type: 'identity', regoPolicy: 'x'.repeat(9000) });
    expect(large.status).toBe(413);

    demo.sandboxes.bySession.values().next().value.refreshes = 100;
    expect((await request(demo.app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(429);
    expect((await request(demo.app).post('/api/v1/auth/logout').set(auth)).status).toBe(200);
  });

  it('answers malformed requests with a 4xx and ignores an oversized request id', async () => {
    const { auth } = await start(demo.app);
    const bad = await request(demo.app).post('/api/v1/policies').set(auth)
      .set('Content-Type', 'application/json').set('X-Request-ID', 'x'.repeat(5000)).send('{');
    expect(bad.status).toBe(400);
    expect(bad.headers['x-request-id']).toHaveLength(36);
  });

  it('limits how many changes one copy accepts', async () => {
    const { auth } = await start(demo.app);
    demo.sandboxes.bySession.values().next().value.writes = 100;
    const res = await request(demo.app).post('/api/v1/policies').set(auth)
      .send({ name: 'One too many', description: 'x', type: 'identity' });
    expect(res.status).toBe(429);
    expect((await request(demo.app).get('/api/v1/policies').set(auth)).status).toBe(200);
  });
});

describe('Demo event stream', () => {
  let demo;
  let server;
  let port;

  beforeAll(async () => {
    demo = build();
    server = createServer(demo.app);
    const wss = initWebSocket(server, (sid) => demo.sandboxes.get(sid)?.container);
    demo.sandboxes.onDispose = (container) => wss.closeStream(container);
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    port = server.address().port;
  });
  afterAll(() => {
    demo.sandboxes.stop();
    server.close();
  });

  const connect = (token) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, [WS_PROTOCOL, `bearer.${token}`]);
    ws.messages = [];
    ws.on('message', (m) => {
      ws.messages.push(JSON.parse(m).type);
      if (ws.messages.length === 1) resolve(ws);
    });
    ws.on('error', reject);
  });

  it('survives a malformed upgrade request', async () => {
    for (const target of ['//', '///', '/\\', 'http://[']) {
      const reply = await new Promise((resolve, reject) => {
        const socket = connectSocket(port, '127.0.0.1', () => {
          socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`);
        });
        socket.on('data', (d) => resolve(String(d)));
        socket.on('error', reject);
      });
      expect(reply).toMatch(/^HTTP\/1\.1 404/);
    }
    expect((await request(demo.app).get('/api/v1/demo/status')).status).toBe(200);
  });

  it('limits connections per session', async () => {
    const { res } = await start(demo.app);
    const sockets = await Promise.all(Array.from({ length: 10 }, () => connect(res.body.data.token)));
    await expect(connect(res.body.data.token)).rejects.toThrow('429');
    sockets.forEach((ws) => ws.close());
  });

  it('delivers findings only to the visitor who sent them, and closes with the copy', async () => {
    const a = await start(demo.app);
    const b = await start(demo.app);
    const wsA = await connect(a.res.body.data.token);
    const wsB = await connect(b.res.body.data.token);

    await request(demo.app).post('/api/v1/demo/event').set(a.auth);
    await vi.waitFor(() => expect(wsA.messages).toContain('THREAT_DETECTED'));

    const closed = new Promise((resolve) => { wsA.on('close', resolve); });
    await request(demo.app).post('/api/v1/auth/logout').set(a.auth);
    expect(await closed).toBe(4401);
    expect(wsB.messages).toEqual(['SYSTEM_INFO']);
    wsB.close();
  });
});

describe('GuardDuty severity bands', () => {
  it.each([[9.5, 'critical'], [9, 'critical'], [8.9, 'high'], [7, 'high'], [6.9, 'medium'], [4, 'medium'], [3.9, 'low']])(
    'maps %s to %s', (severity, expected) => {
      const event = { source: 'aws.guardduty', 'detail-type': 'GuardDuty Finding', detail: { type: 'Recon:EC2/Portscan', severity } };
      expect(parseCloudEvent(event).severity).toBe(expected);
    });
});
