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
});
