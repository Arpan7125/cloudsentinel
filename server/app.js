import express from 'express';
import cookieParser from 'cookie-parser';
import { requestId, helmetMiddleware, corsMiddleware } from './middleware/security.js';
import { httpLogger } from './middleware/logger.js';
import { auditContext } from './middleware/auditMiddleware.js';
import { ApiResponse } from './middleware/responseEnvelope.js';
import { errorHandler } from './middleware/errorHandler.js';
import { setSessionValidator } from './middleware/auth.js';

import { createHealthRoutes } from './routes/health.js';
import { createAuthRoutes } from './routes/auth.js';
import { createOverviewRoutes } from './routes/overview.js';
import { createThreatRoutes } from './routes/threats.js';
import { createSessionRoutes } from './routes/sessions.js';
import { createWorkloadRoutes } from './routes/workloads.js';
import { createAttestationRoutes } from './routes/attestation.js';
import { createPqcRoutes } from './routes/pqc.js';
import { createPolicyRoutes } from './routes/policies.js';
import { createComplianceRoutes } from './routes/compliance.js';
import { createPredictionRoutes } from './routes/predictions.js';
import { createEventsRoutes } from './routes/events.js';
import { createConfigRoutes } from './routes/config.js';
import { createAuditRoutes } from './routes/audit.js';
import { createDevicePostureRoutes } from './routes/devicePosture.js';

/**
 * @param options.sessionValidator decides whether a token's session is live;
 *   defaults to this container's own sessions.
 * @param options.trustProxy Express "trust proxy" setting.
 */
export function createApp(container, { sessionValidator, trustProxy = 'loopback' } = {}) {
  const app = express();

  // The Vite dev/preview server proxies /api from loopback and sets
  // X-Forwarded-For, so trust it from there only: req.ip is then the real
  // client address instead of the proxy's. Behind a hosting provider's proxy,
  // server.js passes the number of hops from TRUST_PROXY_HOPS instead.
  app.set('trust proxy', trustProxy);

  // A token is only honoured while its login session is active.
  setSessionValidator(sessionValidator ?? ((sessionId) => container.services.sessions.isActive(sessionId)));

  // Standard middleware
  app.use(requestId);
  app.use(httpLogger);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(cookieParser());
  app.use(express.json());
  app.use(auditContext);

  // Tells the sign-in page this is not the public demo (see demo/app.js).
  app.get('/api/v1/demo/status', (req, res) => res.json(ApiResponse.success({ enabled: false })));

  // Health and Spec Routes
  app.use('/api/v1', createHealthRoutes(container.db));

  // Domain API Routes
  app.use('/api/v1/auth', createAuthRoutes(container.services.audit, container.services.sessions, container.services.mfa, container.services.account, container.services.google, container.db));
  app.use('/api/v1/overview', createOverviewRoutes(container.services.overview));
  app.use('/api/v1/threats', createThreatRoutes(container.services.threats));
  app.use('/api/v1/sessions', createSessionRoutes(container.services.sessions));
  app.use('/api/v1/workloads', createWorkloadRoutes(container.services.workloads));
  app.use('/api/v1/attestation', createAttestationRoutes(container.services.attestation));
  app.use('/api/v1/pqc', createPqcRoutes(container.services.pqc));
  app.use('/api/v1/policies', createPolicyRoutes(container.services.policies));
  app.use('/api/v1/compliance', createComplianceRoutes(container.services.compliance));
  app.use('/api/v1/predictions', createPredictionRoutes(container.services.predictions));
  app.use('/api/v1/events', createEventsRoutes(container.services.threats));
  app.use('/api/v1/config', createConfigRoutes(container.emailService));
  app.use('/api/v1/audit', createAuditRoutes(container.services.audit));
  app.use('/api/v1/device-posture', createDevicePostureRoutes(container.services.sessions));

  // Central error handling middleware
  app.use(errorHandler);

  return app;
}
