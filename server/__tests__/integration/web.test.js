import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';
import { withWeb } from '../../web.js';
import { queryInt } from '../../lib/queryInt.js';

describe('Serving the dashboard and API from one address', () => {
  let app;
  let dist;

  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudsentinel-dist-'));
    fs.mkdirSync(path.join(dist, 'assets'));
    fs.writeFileSync(path.join(dist, 'index.html'), '<title>CloudSentinel</title>');
    fs.writeFileSync(path.join(dist, 'assets', 'app-1.js'), 'x');
    app = withWeb(createApp(await createContainer()), { dist });
  });
  afterAll(() => fs.rmSync(dist, { recursive: true, force: true }));

  it('serves the app for page addresses, with a content security policy', async () => {
    for (const url of ['/', '/threats']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      expect(res.text).toContain('CloudSentinel');
      expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    }
  });

  it('answers a missing file or endpoint with 404, not the page', async () => {
    expect((await request(app).get('/assets/app-1.js')).headers['cache-control']).toContain('immutable');
    expect((await request(app).get('/assets/old.js')).status).toBe(404);
    const api = await request(app).get('/api/v1/nothing');
    expect(api.status).toBe(404);
    expect(api.body.error.code).toBe('ERR_NOT_FOUND');
  });

  it('accepts a POST from its own page and gives other sites no CORS access', async () => {
    const post = (origin) => request(app).post('/api/v1/auth/login').set('Host', 'demo.example').set('Origin', origin)
      .send({ username: 'admin', password: 'wrong' });
    expect((await post('https://demo.example')).status).toBe(401);
    const foreign = await post('https://other.example');
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('reports that it is not the demo, and that the database answers', async () => {
    expect((await request(app).get('/api/v1/demo/status')).body.data).toEqual({ enabled: false });
    expect((await request(app).get('/api/v1/health')).body.data.database).toBe('connected');
  });
});

describe('queryInt', () => {
  const range = { fallback: 7, max: 90 };
  it('limits numbers to the range and ignores anything else', () => {
    expect(queryInt('30', range)).toBe(30);
    expect(queryInt('1000000000', range)).toBe(90);
    expect(queryInt('-5', range)).toBe(1);
    expect(queryInt('abc', range)).toBe(7);
    expect(queryInt(undefined, range)).toBe(7);
  });
});
