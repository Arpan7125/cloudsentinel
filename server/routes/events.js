import { Router } from 'express';
import { z } from 'zod';
import { timingSafeEqual } from 'crypto';
import { ApiResponse } from '../middleware/responseEnvelope.js';
import { getIntegrationStatus } from '../config/integrations.js';
import { logger } from '../middleware/logger.js';

/**
 * Inbound cloud security event ingestion.
 *
 * Two envelope shapes are recognised, and only those two:
 *   1. AWS GuardDuty Finding, delivered by an EventBridge API destination.
 *   2. GCP Pub/Sub push message whose data payload is a Security Command Center
 *      finding or an equivalent JSON object.
 *
 * Anything else is rejected with 400. The previous implementation accepted any
 * JSON body and back-filled the gaps — source IP became 8.8.8.8, risk score
 * became 50 — so a malformed or unrelated payload still produced a complete,
 * confident-looking threat record. Fields the event does not carry are now
 * stored as null and rendered as "not reported".
 */

// ---------------------------------------------------------------------------
// AWS GuardDuty
// ---------------------------------------------------------------------------

/**
 * Subset of the GuardDuty Finding shape that this platform reads.
 * Reference: EventBridge event with "detail-type": "GuardDuty Finding".
 */
const guardDutyEnvelope = z.object({
  source: z.literal('aws.guardduty'),
  'detail-type': z.literal('GuardDuty Finding'),
  region: z.string().optional(),
  time: z.string().optional(),
  detail: z.object({
    id: z.string().optional(),
    type: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    // GuardDuty severity is a float from 0.1 to 8.9.
    severity: z.number().min(0).max(10),
    accountId: z.string().optional(),
    resource: z.object({
      resourceType: z.string().optional(),
      instanceDetails: z.object({ instanceId: z.string().optional() }).partial().optional(),
    }).partial().optional(),
    service: z.object({
      action: z.object({
        actionType: z.string().optional(),
        networkConnectionAction: z.object({
          protocol: z.string().optional(),
          remoteIpDetails: z.object({
            ipAddressV4: z.string().optional(),
            country: z.object({ countryName: z.string().optional() }).partial().optional(),
            city: z.object({ cityName: z.string().optional() }).partial().optional(),
            geoLocation: z.object({ lat: z.number(), lon: z.number() }).partial().optional(),
          }).partial().optional(),
        }).partial().optional(),
        awsApiCallAction: z.object({
          remoteIpDetails: z.object({
            ipAddressV4: z.string().optional(),
            country: z.object({ countryName: z.string().optional() }).partial().optional(),
            city: z.object({ cityName: z.string().optional() }).partial().optional(),
            geoLocation: z.object({ lat: z.number(), lon: z.number() }).partial().optional(),
          }).partial().optional(),
        }).partial().optional(),
      }).partial().optional(),
    }).partial().optional(),
  }),
});

/**
 * Maps GuardDuty's 0.1-8.9 severity scale onto this platform's bands, using the
 * thresholds AWS documents. GuardDuty publishes no "critical" tier, so findings
 * never map to critical — inflating 8.9 to critical would misstate what AWS said.
 */
function mapGuardDutySeverity(severity) {
  if (severity >= 7.0) return 'high';
  if (severity >= 4.0) return 'medium';
  return 'low';
}

function fromGuardDuty(envelope) {
  const d = envelope.detail;
  const action = d.service?.action ?? {};
  const remote =
    action.networkConnectionAction?.remoteIpDetails
    ?? action.awsApiCallAction?.remoteIpDetails
    ?? null;

  const geo = remote?.geoLocation;
  const region = remote?.city?.cityName ?? envelope.region ?? null;

  return {
    title: d.title ?? d.type,
    description: d.description ?? `GuardDuty finding of type ${d.type}.`,
    severity: mapGuardDutySeverity(d.severity),
    status: 'active',
    sourceIp: remote?.ipAddressV4 ?? null,
    destinationIp: d.resource?.instanceDetails?.instanceId ?? null,
    protocol: action.networkConnectionAction?.protocol ?? null,
    category: d.type.split(':')[0] || 'GuardDuty Finding',
    mitreTactic: null,
    // GuardDuty's own severity, rescaled to 0-100. Not a score this platform invented.
    riskScore: Math.round(d.severity * 10),
    lat: typeof geo?.lat === 'number' ? geo.lat : null,
    lng: typeof geo?.lon === 'number' ? geo.lon : null,
    region,
    country: remote?.country?.countryName ?? null,
    source: 'aws-guardduty',
    affectedResources: d.resource?.resourceType ? [d.resource.resourceType] : [],
  };
}

// ---------------------------------------------------------------------------
// GCP Pub/Sub push
// ---------------------------------------------------------------------------

const pubSubEnvelope = z.object({
  message: z.object({
    data: z.string().min(1), // base64-encoded JSON
    messageId: z.string().optional(),
    attributes: z.record(z.string(), z.string()).optional(),
    publishTime: z.string().optional(),
  }),
  subscription: z.string().optional(),
});

/** Payload carried inside a Pub/Sub message after base64 decoding. */
const pubSubFinding = z.object({
  category: z.string(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']),
  description: z.string().optional(),
  resourceName: z.string().optional(),
  sourceProperties: z.object({
    sourceIp: z.string().optional(),
    protocol: z.string().optional(),
  }).partial().optional(),
  // Fields of the SCC Finding resource used when present.
  access: z.object({
    callerIp: z.string().optional(),
    callerIpGeo: z.object({ regionCode: z.string().optional() }).partial().optional(),
  }).partial().optional(),
  mitreAttack: z.object({ primaryTactic: z.string().optional() }).partial().optional(),
});

function fromPubSub(envelope) {
  let decoded;
  try {
    decoded = JSON.parse(Buffer.from(envelope.message.data, 'base64').toString('utf8'));
  } catch {
    throw new UnsupportedEventError('Pub/Sub message.data is not base64-encoded JSON.');
  }

  // A Security Command Center notification wraps the finding:
  // { "notificationConfigName": "...", "finding": { ... }, "resource": { ... } }.
  // A bare finding object (e.g. from a Log Router sink) is accepted as well.
  const parsed = pubSubFinding.safeParse(decoded?.finding ?? decoded);
  if (!parsed.success) {
    throw new UnsupportedEventError(
      'Decoded Pub/Sub payload does not match a Security Command Center finding: '
      + parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')
    );
  }

  const f = parsed.data;
  return {
    title: f.category,
    description: f.description ?? `Security Command Center finding: ${f.category}.`,
    severity: f.severity.toLowerCase(),
    status: 'active',
    sourceIp: f.sourceProperties?.sourceIp ?? f.access?.callerIp ?? null,
    // The affected resource is a resource name, not an address; it is stored
    // in affectedResources below.
    destinationIp: null,
    protocol: f.sourceProperties?.protocol ?? null,
    category: f.category,
    mitreTactic: f.mitreAttack?.primaryTactic ?? null,
    // SCC reports a severity band, not a numeric score. Leaving this null is
    // correct; deriving a number from a band would be inventing precision.
    riskScore: null,
    lat: null,
    lng: null,
    region: null,
    // SCC reports the caller's country (ISO code) but not coordinates, so these
    // findings are listed but not plotted on the map.
    country: f.access?.callerIpGeo?.regionCode ?? null,
    source: 'gcp-pubsub',
    affectedResources: f.resourceName ? [f.resourceName] : [],
  };
}

/** The envelope, or what it carries, is not a shape this platform reads. */
export class UnsupportedEventError extends Error {
  constructor(message, issues = []) {
    super(message);
    this.name = 'UnsupportedEventError';
    this.issues = issues;
  }
}

/** Turns a recognised cloud event into threat fields, or throws UnsupportedEventError. */
export function parseCloudEvent(payload) {
  const guardDuty = guardDutyEnvelope.safeParse(payload);
  if (guardDuty.success) return fromGuardDuty(guardDuty.data);

  const pubSub = pubSubEnvelope.safeParse(payload);
  if (pubSub.success) return fromPubSub(pubSub.data);

  throw new UnsupportedEventError(
    'Unrecognised event envelope. This endpoint accepts an AWS GuardDuty Finding '
    + '(source "aws.guardduty", detail-type "GuardDuty Finding") or a GCP Pub/Sub push message.',
    { guardDutyIssues: guardDuty.error.issues, pubSubIssues: pubSub.error.issues }
  );
}

// ---------------------------------------------------------------------------
// Shared-secret check
// ---------------------------------------------------------------------------

function tokenMatches(provided, expected) {
  if (typeof provided !== 'string' || provided.length === 0) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createEventsRoutes(threatService) {
  const router = Router();

  /** Tells the dashboard whether ingestion is configured and what it accepts. */
  router.get('/status', (req, res) => {
    const { cloudEvents } = getIntegrationStatus();
    res.json(ApiResponse.success({
      configured: cloudEvents.configured,
      requires: cloudEvents.requires,
      detail: cloudEvents.detail,
      acceptedSources: ['aws-guardduty', 'gcp-pubsub'],
    }));
  });

  router.post('/cloud', (req, res, next) => {
    try {
      const { cloudEvents } = getIntegrationStatus();

      // Without a shared secret this endpoint would let anyone write threat
      // records into the dashboard. Refuse rather than run unauthenticated.
      if (!cloudEvents.configured) {
        return res.status(503).json(ApiResponse.error(
          'Cloud event ingestion is not configured. Set CLOUD_EVENTS_SECRET to enable this endpoint.',
          'ERR_INTEGRATION_NOT_CONFIGURED',
          503
        ));
      }

      // Header for EventBridge; ?token= for GCP Pub/Sub push, which cannot set
      // custom headers. The query value is redacted from request logs.
      const provided = req.get('X-CloudSentinel-Token') ?? (typeof req.query.token === 'string' ? req.query.token : undefined);
      if (!tokenMatches(provided, process.env.CLOUD_EVENTS_SECRET)) {
        logger.warn(`[Events] Rejected webhook with missing or invalid token from ${req.ip}`);
        return res.status(401).json(ApiResponse.error(
          'Missing or invalid token. Send it in the X-CloudSentinel-Token header, or as ?token= for GCP Pub/Sub push.',
          'ERR_UNAUTHORIZED',
          401
        ));
      }

      const threatInput = parseCloudEvent(req.body);
      const threat = threatService.create(threatInput, {
        actor: `webhook:${threatInput.source}`,
        ipAddress: req.ip,
        requestId: req.id,
      });

      logger.info(`[Events] Ingested ${threatInput.source} event: ${threat.title} (${threat.severity})`);

      res.json(ApiResponse.success({
        message: 'Event ingested',
        threatId: threat.id,
        source: threatInput.source,
      }));
    } catch (err) {
      // Shape recognised but contents unusable — report that precisely.
      if (err instanceof UnsupportedEventError) {
        return res.status(400).json(ApiResponse.error(err.message, 'ERR_UNSUPPORTED_EVENT_SHAPE', 400, err.issues));
      }
      next(err);
    }
  });

  return router;
}
