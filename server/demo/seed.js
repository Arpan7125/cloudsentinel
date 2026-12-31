import { randomBytes } from 'crypto';
import { parseCloudEvent } from '../routes/events.js';
import { HISTORY, SESSIONS, POLICIES, WORKLOADS, PQC_SERVICES, CONTROLS } from './sampleData.js';

const newId = () => randomBytes(8).toString('hex');

/** Fills an empty container with the sample data. See sampleData.js. */
export function seedDemo({ repos, services, engines }) {
  const now = Date.now();

  for (const { ago, event, resolved } of HISTORY) {
    const threat = repos.threats.insert({ ...parseCloudEvent(event), detectedAt: new Date(now - ago).toISOString() });
    if (resolved) repos.threats.updateStatus(threat.id, 'resolved');
  }

  for (const s of SESSIONS) {
    const createdAt = new Date(now - s.ageHours * 3600 * 1000);
    const attributes = {
      id: newId(),
      userId: `sample-${s.username}`,
      username: s.username,
      email: `${s.username}@example.com`,
      ipAddress: s.ip,
      // As for a real sign-in: no geolocation service is connected.
      location: '',
      deviceStatus: 'non-compliant',
      mfaStatus: s.mfa === 'none' ? 'none' : 'verified',
      mfaMethod: s.mfa,
      role: s.role,
      edrActive: false,
      diskEncrypted: false,
      osPatch: 'unknown',
      networkSegment: s.network,
      ipReputation: s.reputation,
      geoVelocity: s.geoVelocity ?? 0,
      loginHour: s.loginHour,
      createdAt: createdAt.toISOString(),
      expiresAt: new Date(createdAt.getTime() + 7 * 24 * 3600 * 1000).toISOString(),
    };
    const session = repos.sessions.create({ ...attributes, scores: engines.zta.evaluateTrust(attributes) });
    if (s.posture) {
      services.sessions.applyDevicePosture(
        { username: s.username, source: 'sample-data', ...s.posture },
        s.ip,
        { actor: 'demo:sample-data' }
      );
    }
    if (!session) throw new Error('Sample session was not stored');
  }

  for (const p of POLICIES) repos.policies.create({ id: newId(), ...p });
  for (const w of WORKLOADS) repos.workloads.create({ id: newId(), ...w });
  for (const q of PQC_SERVICES) repos.pqc.createService({ id: newId(), ...q });
  for (const c of CONTROLS) repos.compliance.create({ id: newId(), ...c });

  // One real pass of the scorer over these rows, so its page is not empty for
  // the first minute.
  engines.anomaly.tick();

  services.audit.log({
    actor: 'demo:sample-data',
    action: 'DEMO_DATA_LOADED',
    meta: { note: 'Sample rows created for this demo copy.' },
  });
}
