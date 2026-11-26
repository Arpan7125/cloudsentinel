import express from 'express';
import cookieParser from 'cookie-parser';
import { requestId, helmetMiddleware, corsMiddleware } from './middleware/security.js';
import { httpLogger } from './middleware/logger.js';
import { auditContext } from './middleware/auditMiddleware.js';
import { errorHandler } from './middleware/errorHandler.js';
import { setSessionValidator } from './middleware/auth.js';
import { frontendMiddleware } from './middleware/frontend.js';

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
 * Express `trust proxy` from TRUST_PROXY. Defaults to loopback: the Vite
 * dev/preview server proxies /api from there and sets X-Forwarded-For, so
 * req.ip is the real client address instead of the proxy's. Behind a reverse
 * proxy on another host (or a Docker network), set TRUST_PROXY to its address
 * or subnet, or to a hop count such as 1.
 */
export function trustProxySetting(value = process.env.TRUST_PROXY) {
  if (value === undefined || value.trim() === '') return 'loopback';
  const v = value.trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * @param container  services and engines from createContainer()
 * @param options.frontendDir  when set, also serve the built dashboard from
 *   this folder (production: npm start and the Docker image)
 */
export function createApp(container, { frontendDir } = {}) {
  const app = express();

  app.set('trust proxy', trustProxySetting());

  // A token is only honoured while its login session is active.
  setSessionValidator((sessionId) => container.services.sessions.isActive(sessionId));

  // Standard middleware
  app.use(requestId);
  app.use(httpLogger);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(cookieParser());
  app.use(express.json());
  app.use(auditContext);

  // Health and Spec Routes
  app.use('/api/v1', createHealthRoutes());

  // Domain API Routes
  app.use('/api/v1/auth', createAuthRoutes(container.services.audit, container.services.sessions, container.services.mfa, container.services.account, container.services.google));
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

  if (frontendDir) app.use(frontendMiddleware(frontendDir));

  // Central error handling middleware
  app.use(errorHandler);

  return app;
}
