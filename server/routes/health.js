import { Router } from 'express';
import { ApiResponse } from '../middleware/responseEnvelope.js';

export function createHealthRoutes(db) {
  const router = Router();

  router.get('/health', (req, res) => {
    // Asks the database, so "connected" is a result rather than a constant.
    let database = 'connected';
    try {
      db?.prepare('SELECT 1 AS ok').get();
    } catch {
      database = 'unavailable';
    }
    const ok = database === 'connected';
    res.status(ok ? 200 : 503).json(ApiResponse.success({
      status: ok ? 'ok' : 'degraded',
      version: '1.0.0',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      database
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
