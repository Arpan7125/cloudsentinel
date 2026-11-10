import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';

/**
 * Pins the behaviours the dashboard depends on for showing real data:
 * a login opens a scored session, revoking it invalidates the token, records
 * created through the API are what the read endpoints return, and nothing
 * reports a measurement that was never taken.
 */
describe('Live data paths', () => {
  let app;
  const password = process.env.ADMIN_PASSWORD;

  const login = () => request(app).post('/api/v1/auth/login').send({ username: 'admin', password });

  beforeAll(async () => {
    const container = await createContainer();
    app = createApp(container);
  });

  it('opens and scores a Zero-Trust session on login', async () => {
    const res = await login();
    expect(res.status).toBe(200);
    const token = res.body.data.token;

    const sessions = await request(app).get('/api/v1/sessions').set('Authorization', `Bearer ${token}`);
    const mine = sessions.body.data.find((s) => s.username === 'admin' && s.status === 'active');
    expect(mine).toBeTruthy();
    // A password login carries no MFA or device posture, so none is credited.
    expect(mine.mfaStatus).toBe('none');
    expect(mine.deviceStatus).toBe('non-compliant');
    expect(mine.subScores.device).toBe(0);
    expect(mine.location).toBeNull();
    expect(mine.trustScore).toBeGreaterThan(0);
    expect(mine.trustScore).toBeLessThan(100);
  });

  it('rejects a token once its session is revoked', async () => {
    const res = await login();
    const token = res.body.data.token;
    const auth = { Authorization: `Bearer ${token}` };

    const sessions = await request(app).get('/api/v1/sessions').set(auth);
    const newest = sessions.body.data[0];

    const revoke = await request(app).post(`/api/v1/sessions/${newest.id}/revoke`).set(auth);
    expect(revoke.status).toBe(200);

    const after = await request(app).get('/api/v1/threats').set(auth);
    expect(after.status).toBe(401);
  });

  it('records the signed-in user as the audit actor', async () => {
    const token = (await login()).body.data.token;
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).post('/api/v1/policies').set(auth)
      .send({ name: 'Audit actor check', description: 'x', type: 'identity' });

    const audit = await request(app).get('/api/v1/audit?action=POLICY_CREATED').set(auth);
    expect(audit.body.data.items[0].actor).toBe('admin');
  });

  it('rejects a simulation threshold outside the 0–100 trust range', async () => {
    const token = (await login()).body.data.token;
    const auth = { Authorization: `Bearer ${token}` };
    const policy = await request(app).post('/api/v1/policies').set(auth)
      .send({ name: 'Threshold check', description: 'x', type: 'identity' });
    const policyId = policy.body.data.id;

    for (const minTrustScore of ['abc', -5, 101, null]) {
      const res = await request(app).post('/api/v1/policies/simulate').set(auth)
        .send({ policyId, parameters: { minTrustScore } });
      expect(res.status).toBe(400);
    }
    const ok = await request(app).post('/api/v1/policies/simulate').set(auth)
      .send({ policyId, parameters: { minTrustScore: 50 } });
    expect(ok.status).toBe(200);
    expect(ok.body.data.minTrustScore).toBe(50);
  });

  it('creates records that the read endpoints then return', async () => {
    const token = (await login()).body.data.token;
    const auth = { Authorization: `Bearer ${token}` };

    const policy = await request(app).post('/api/v1/policies').set(auth)
      .send({ name: 'Require MFA', description: 'Deny sessions without MFA', type: 'identity', ruleCount: 1 });
    expect(policy.status).toBe(201);
    expect(policy.body.data.violations).toBe(0);

    const pqc = await request(app).post('/api/v1/pqc/inventory').set(auth).send({
      name: 'Customer API TLS', shortName: 'ML-KEM-768', type: 'kem', nistStatus: 'standardized',
      migrationProgress: 40, keySize: '1184 B', securityLevel: 3,
    });
    expect(pqc.status).toBe(201);

    const control = await request(app).post('/api/v1/compliance').set(auth).send({
      framework: 'soc2', controlId: 'CC6.1', controlName: 'Logical access', category: 'Access control',
      status: 'partial', score: 60,
    });
    expect(control.status).toBe(201);

    const summaries = await request(app).get('/api/v1/compliance/summaries').set(auth);
    const soc2 = summaries.body.data.find((s) => s.framework === 'soc2');
    const hipaa = summaries.body.data.find((s) => s.framework === 'hipaa');
    expect(soc2.totalControls).toBeGreaterThan(0);
    expect(soc2.lastAudit).toBeTruthy();
    expect(soc2.nextAudit).toBeNull();
    // Nothing assessed for HIPAA, so nothing is reported.
    expect(hipaa.overallScore).toBeNull();
    expect(hipaa.lastAudit).toBeNull();

    const stats = await request(app).get('/api/v1/overview/stats').set(auth);
    expect(stats.body.data.pqcCoverage).toBe(40);
    expect(stats.body.data.activeSessions).toBeGreaterThan(0);
  });

  it('never reports attestation health for unattested workloads', async () => {
    const token = (await login()).body.data.token;
    const auth = { Authorization: `Bearer ${token}` };

    const workload = await request(app).post('/api/v1/workloads').set(auth)
      .send({ name: 'payments-enclave', type: 'enclave', provider: 'intel-sgx' });
    expect(workload.status).toBe(201);
    expect(workload.body.data.attestationHealth).toBeNull();
    expect(workload.body.data.measurement).toBeNull();

    const stats = await request(app).get('/api/v1/overview/stats').set(auth);
    expect(stats.body.data.attestationHealth).toBeNull();
  });

  it('rejects invalid input', async () => {
    const token = (await login()).body.data.token;
    const res = await request(app).post('/api/v1/compliance').set('Authorization', `Bearer ${token}`).send({
      framework: 'soc2', controlId: 'X', controlName: 'X', category: 'X', status: 'compliant', score: 150, maxScore: 100,
    });
    expect(res.status).toBe(400);
  });
});
