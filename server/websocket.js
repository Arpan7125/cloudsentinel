import { WebSocketServer } from 'ws';
import { Events } from './eventBus.js';
import { logger } from './middleware/logger.js';

export function initWebSocket(httpServer, container) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  const clients = new Set();

  wss.on('connection', (ws) => {
    clients.add(ws);
    logger.info(`[WebSocket] Client connected (Active: ${clients.size})`);

    // Initial system status push
    ws.send(JSON.stringify({
      type: 'SYSTEM_INFO',
      payload: {
        message: 'Connected to the CloudSentinel event stream.',
        adminEmailConfigured: !!container.emailService.getAdminEmail(),
        recipientEmail: container.emailService.getAdminEmail()
      },
      timestamp: new Date().toISOString()
    }));

    ws.on('close', () => {
      clients.delete(ws);
      logger.info(`[WebSocket] Client disconnected (Active: ${clients.size})`);
    });

    ws.on('error', (err) => {
      logger.error('[WebSocket] Socket error:', err);
      clients.delete(ws);
    });
  });

  const broadcast = (data) => {
    const serialized = JSON.stringify(data);
    clients.forEach((client) => {
      if (client.readyState === 1) { // OPEN
        client.send(serialized);
      }
    });
  };

  // Wire EventBus to WebSocket broadcasts
  container.eventBus.on(Events.THREAT_DETECTED, ({ threat }) => {
    broadcast({ type: 'THREAT_DETECTED', payload: threat, timestamp: new Date().toISOString() });
  });

  container.eventBus.on(Events.THREAT_RESOLVED, ({ threat }) => {
    broadcast({ type: 'THREAT_RESOLVED', payload: threat, timestamp: new Date().toISOString() });
  });

  container.eventBus.on(Events.TRUST_SCORE_CHANGE, (payload) => {
    broadcast({ type: 'TRUST_SCORE_CHANGE', payload, timestamp: new Date().toISOString() });
  });

  container.eventBus.on(Events.ATTESTATION_RESULT, (payload) => {
    broadcast({ type: 'ATTESTATION_RESULT', payload, timestamp: new Date().toISOString() });
  });

  container.eventBus.on(Events.POLICY_VIOLATION, (payload) => {
    broadcast({ type: 'POLICY_VIOLATION', payload, timestamp: new Date().toISOString() });
  });

  logger.info('[WebSocket] Server integration fully wired to EventBus.');
  return wss;
}
