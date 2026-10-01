import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';

export function createHealthRoutes() {
  const router = Router();

  router.get('/health', (req, res) => {
    res.json(ApiResponse.success({
      status: 'ok',
      version: '1.0.0',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      database: 'connected'
    }));
  });

  router.get('/openapi.json', (req, res) => {
    res.json(ApiResponse.success({
      openapi: '3.0.0',
      info: {
        title: 'CloudSentinel Core API',
        description: 'Zero-Trust, Confidential Computing and PQC orchestration endpoint schemas',
        version: '1.0.0'
      },
      paths: {
        '/api/v1/health': { get: { summary: 'Check health status' } },
        '/api/v1/auth/login': { post: { summary: 'Authenticate user and issue JWT' } },
        '/api/v1/threats': { get: { summary: 'List all active and historical incidents' } }
      }
    }));
  });

  return router;
}
