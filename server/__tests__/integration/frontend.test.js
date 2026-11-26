import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frontendMiddleware } from '../../middleware/frontend.js';

describe('production frontend serving', () => {
  let root;
  let app;

  beforeAll(() => {
    // A dot-folder in the path, like .claude/worktrees: send() would refuse
    // index.html if it were given as an absolute path.
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-front-'));
    const dist = path.join(root, '.hidden', 'dist');
    fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
    fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), 'console.log(1)');
    fs.writeFileSync(path.join(dist, 'favicon.svg'), '<svg/>');

    app = express();
    app.get('/api/v1/health', (req, res) => res.json({ ok: true }));
    app.use(frontendMiddleware(dist));
    app.use((req, res) => res.status(404).json({ notFound: true }));
  });

  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it('serves index.html for the root and for client-side routes, uncached', async () => {
    for (const url of ['/', '/login', '/account/security']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      expect(res.text).toContain('id="root"');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('serves hashed assets with a long cache lifetime', async () => {
    const res = await request(app).get('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/max-age=31536000.*immutable/);
  });

  it('404s a missing asset instead of answering with index.html', async () => {
    const res = await request(app).get('/assets/missing.js');
    expect(res.status).toBe(404);
  });

  it('serves other static files', async () => {
    const res = await request(app).get('/favicon.svg');
    expect(res.status).toBe(200);
  });

  it('leaves API routes, unknown API paths and non-GET requests alone', async () => {
    expect((await request(app).get('/api/v1/health')).body).toEqual({ ok: true });
    expect((await request(app).get('/api/v1/nope')).body).toEqual({ notFound: true });
    expect((await request(app).post('/login')).status).toBe(404);
  });

  it('refuses to start without a build', () => {
    expect(() => frontendMiddleware(path.join(root, 'no-such-dist'))).toThrow(/npm run build/);
  });
});
