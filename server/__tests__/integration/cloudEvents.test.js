import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { createContainer } from '../../container.js';

/**
 * The ingestion endpoint is the one place an outside party can write security
 * records into this platform. These tests pin the two behaviours that matter:
 * unrecognised payloads are rejected outright, and fields the source event did
 * not report are stored as null rather than back-filled.
 */
describe('Cloud event ingestion', () => {
  let app;
  let authToken;
  const SECRET = 'test-ingestion-secret';

  beforeAll(async () => {
    process.env.CLOUD_EVENTS_SECRET = SECRET;
    const container = await createContainer();
    app = createApp(container);

    // /threats requires auth. Without a token the reads below would 401 and the
    // assertions on stored values would silently pass over undefined.
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: process.env.ADMIN_PASSWORD });
    authToken = login.body?.data?.token;
    expect(authToken, 'integration tests need a working admin login').toBeTruthy();
  });

  afterAll(() => {
    delete process.env.CLOUD_EVENTS_SECRET;
  });

  const guardDutyFinding = (overrides = {}) => ({
    source: 'aws.guardduty',
    'detail-type': 'GuardDuty Finding',
    region: 'us-east-1',
    detail: {
      type: 'UnauthorizedAccess:EC2/SSHBruteForce',
      title: 'SSH brute force',
      description: 'Repeated SSH login failures.',
      severity: 7.5,
      service: {
        action: {
          networkConnectionAction: {
            protocol: 'TCP',
            remoteIpDetails: {
              ipAddressV4: '198.51.100.7',
              country: { countryName: 'Romania' },
              geoLocation: { lat: 44.43, lon: 26.1 },
            },
          },
        },
      },
      ...overrides,
    },
  });

  const post = (body, token = SECRET) =>
    request(app).post('/api/v1/events/cloud').set('X-CloudSentinel-Token', token).send(body);

  /** Fetches a stored threat by id, authenticated. */
  const fetchThreat = async (id) => {
    const list = await request(app).get('/api/v1/threats').set('Authorization', `Bearer ${authToken}`);
    expect(list.status).toBe(200);
    const found = list.body.data.find((t) => t.id === id);
    expect(found, `threat ${id} should have been stored`).toBeDefined();
    return found;
  };

  describe('authentication', () => {
    it('rejects a request with no token', async () => {
      const res = await request(app).post('/api/v1/events/cloud').send(guardDutyFinding());
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('ERR_UNAUTHORIZED');
    });

    it('rejects a request with the wrong token', async () => {
      const res = await post(guardDutyFinding(), 'wrong-secret');
      expect(res.status).toBe(401);
    });
  });

  describe('payload validation', () => {
    it('rejects an arbitrary JSON body instead of inventing the missing fields', async () => {
      // This exact shape used to be accepted and stored with sourceIp 8.8.8.8
      // and riskScore 50.
      const res = await post({ type: 'THREAT_DETECTED', title: 'anything', severity: 'critical' });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ERR_UNSUPPORTED_EVENT_SHAPE');
    });

    it('rejects a GuardDuty envelope with an out-of-range severity', async () => {
      const res = await post(guardDutyFinding({ severity: 42 }));
      expect(res.status).toBe(400);
    });

    it('rejects a Pub/Sub message whose data is not base64 JSON', async () => {
      const res = await post({ message: { data: 'not-base64-json' } });
      expect(res.status).toBe(400);
    });

    it('rejects a Pub/Sub payload that is not a Security Command Center finding', async () => {
      const data = Buffer.from(JSON.stringify({ hello: 'world' })).toString('base64');
      const res = await post({ message: { data } });
      expect(res.status).toBe(400);
    });
  });

  describe('AWS GuardDuty findings', () => {
    it('accepts a well-formed finding', async () => {
      const res = await post(guardDutyFinding());
      expect(res.status).toBe(200);
      expect(res.body.data.source).toBe('aws-guardduty');
    });

    it("rescales GuardDuty's own severity rather than inventing a risk score", async () => {
      const res = await post(guardDutyFinding({ severity: 6.2 }));
      const stored = await fetchThreat(res.body.data.threatId);
      expect(stored.riskScore).toBe(62);
    });

    it('maps severity onto documented bands and never to critical', async () => {
      // GuardDuty publishes no critical tier; 8.9 is its maximum and still "high".
      const res = await post(guardDutyFinding({ severity: 8.9 }));
      expect(res.status).toBe(200);
      const stored = await fetchThreat(res.body.data.threatId);
      expect(stored.severity).toBe('high');
    });
  });

  describe('GCP Pub/Sub push messages', () => {
    const sccFinding = {
      category: 'PERSISTENCE: IAM Anomalous Grant',
      severity: 'HIGH',
      description: 'Anomalous IAM grant detected.',
      resourceName: '//cloudresourcemanager.googleapis.com/projects/demo',
    };

    it('accepts a well-formed push message', async () => {
      const data = Buffer.from(JSON.stringify(sccFinding)).toString('base64');
      const res = await post({ message: { data, messageId: '1' } });
      expect(res.status).toBe(200);
      expect(res.body.data.source).toBe('gcp-pubsub');
    });

    it('accepts the secret as ?token=, since Pub/Sub push cannot set headers', async () => {
      const data = Buffer.from(JSON.stringify(sccFinding)).toString('base64');
      const ok = await request(app).post(`/api/v1/events/cloud?token=${SECRET}`).send({ message: { data, messageId: 'q1' } });
      expect(ok.status).toBe(200);
      const bad = await request(app).post('/api/v1/events/cloud?token=wrong').send({ message: { data, messageId: 'q2' } });
      expect(bad.status).toBe(401);
    });

    it('accepts a real SCC notification, which wraps the finding', async () => {
      const notification = {
        notificationConfigName: 'organizations/123/notificationConfigs/cloudsentinel',
        finding: {
          ...sccFinding,
          access: { callerIp: '198.51.100.23', callerIpGeo: { regionCode: 'IN' } },
          mitreAttack: { primaryTactic: 'PERSISTENCE' },
        },
      };
      const data = Buffer.from(JSON.stringify(notification)).toString('base64');
      const res = await post({ message: { data, messageId: 'scc1' } });
      expect(res.status).toBe(200);
      const stored = await fetchThreat(res.body.data.threatId);
      expect(stored.sourceIp).toBe('198.51.100.23');
      expect(stored.country).toBe('IN');
      expect(stored.mitreTactic).toBe('PERSISTENCE');
      expect(stored.lat).toBeNull();
    });

    it('stores null for fields the finding does not carry', async () => {
      const data = Buffer.from(JSON.stringify(sccFinding)).toString('base64');
      const res = await post({ message: { data, messageId: '2' } });

      const stored = await fetchThreat(res.body.data.threatId);

      // Security Command Center reports a severity band, not an IP, a score, or
      // coordinates. None of these may be filled in.
      expect(stored.sourceIp).toBeNull();
      expect(stored.riskScore).toBeNull();
      expect(stored.lat).toBeNull();
      expect(stored.lng).toBeNull();
      expect(stored.country).toBeNull();
    });
  });

  describe('status endpoint', () => {
    it('reports what the endpoint accepts', async () => {
      const res = await request(app).get('/api/v1/events/status');
      expect(res.status).toBe(200);
      expect(res.body.data.configured).toBe(true);
      expect(res.body.data.acceptedSources).toEqual(['aws-guardduty', 'gcp-pubsub']);
    });
  });
});
