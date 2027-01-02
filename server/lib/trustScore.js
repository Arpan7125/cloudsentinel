/**
 * The trust score: T = 0.30·Identity + 0.25·Device + 0.25·Behaviour + 0.20·Network.
 *
 * Pure functions, so that the start page can weigh a made-up sign-in with exactly
 * the code that scores real sessions. The formula and weights are this project's own.
 */
export const WEIGHTS = { identity: 0.30, device: 0.25, behavior: 0.25, network: 0.20 };

/** Sessions below this score are counted as high risk. */
export const HIGH_RISK = 60;

const DAY = 86400;

export function identityScore(s, now = Date.now()) {
  let score = 100;

  // MFA strength
  if (s.mfaMethod === 'SMS') score -= 30;
  else if (s.mfaMethod !== 'FIDO2' && s.mfaMethod !== 'TOTP') score -= 80;

  // Role privilege penalty
  if (s.role === 'Admin') score -= 10;

  // Age decay over 24 hours
  const age = (now - new Date(s.createdAt).getTime()) / 1000;
  score -= Math.min(100, Math.round((age / DAY) * 100));

  return Math.max(0, score);
}

export function deviceScore(s) {
  let score = 0;
  if (s.deviceStatus === 'compliant') score += 40;
  if (s.edrActive) score += 30;
  if (s.diskEncrypted) score += 30;
  if (s.osPatch === '1-behind') score -= 10;
  if (s.osPatch === 'outdated') score -= 40;
  return Math.max(0, score);
}

export function behaviorScore(s) {
  // Impossible travel: above 900 km/h the behaviour score drops to 0.
  if (s.geoVelocity > 900) return 0;

  // Sign-ins outside standard hours (9:00 - 18:00) get penalized.
  return s.loginHour < 9 || s.loginHour > 18 ? 70 : 100;
}

export function networkScore(s) {
  if (s.ipReputation === 'malicious') return 0;

  let score = 40; // baseline public internet
  if (s.networkSegment === 'vpc') score = 100;
  else if (s.networkSegment === 'vpn') score = 80;

  if (s.ipReputation === 'suspicious') score -= 30;
  return Math.max(0, score);
}

export function trustScore(s, now = Date.now()) {
  const identity = identityScore(s, now);
  const device = deviceScore(s);
  const behavior = behaviorScore(s);
  const network = networkScore(s);
  const total = Math.round(
    WEIGHTS.identity * identity + WEIGHTS.device * device + WEIGHTS.behavior * behavior + WEIGHTS.network * network
  );
  return { total, identity, device, behavior, network };
}
