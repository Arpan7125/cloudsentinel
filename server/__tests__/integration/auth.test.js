import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';

describe('Auth API Integration Tests', () => {
  let app;

  beforeAll(async () => {
    // Creates the schema and the bootstrap admin account. No domain data is
    // inserted — every table starts empty.
    const container = await createContainer();
    app = createApp(container);
  });

  it('should return 401 for invalid credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: 'incorrectpassword' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ERR_UNAUTHORIZED');
  });

  it('should return 200 and access token for admin credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: process.env.ADMIN_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('token');
  });
  it('changes the password, rejects the old one, and ends other sessions', async () => {
    const oldPassword = process.env.ADMIN_PASSWORD;
    const newPassword = 'a-different-long-passphrase-42';
    const first = (await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: oldPassword })).body.data.token;
    const second = (await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: oldPassword })).body.data.token;

    const wrong = await request(app).post('/api/v1/auth/password').set('Authorization', `Bearer ${second}`)
      .send({ currentPassword: 'not-it', newPassword });
    expect(wrong.status).toBe(400);

    const short = await request(app).post('/api/v1/auth/password').set('Authorization', `Bearer ${second}`)
      .send({ currentPassword: oldPassword, newPassword: 'short' });
    expect(short.status).toBe(400);

    const ok = await request(app).post('/api/v1/auth/password').set('Authorization', `Bearer ${second}`)
      .send({ currentPassword: oldPassword, newPassword });
    expect(ok.status).toBe(200);
    expect(ok.body.data.otherSessionsEnded).toBeGreaterThan(0);

    // The session that made the change stays signed in; the other one does not.
    expect((await request(app).get('/api/v1/threats').set('Authorization', `Bearer ${second}`)).status).toBe(200);
    expect((await request(app).get('/api/v1/threats').set('Authorization', `Bearer ${first}`)).status).toBe(401);

    expect((await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: oldPassword })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: newPassword })).status).toBe(200);
    process.env.ADMIN_PASSWORD = newPassword;
  });
});
