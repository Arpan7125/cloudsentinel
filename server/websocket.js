import { WebSocketServer } from 'ws';
import { Events } from './eventBus.js';
import { logger } from './middleware/logger.js';
import { verifyToken, isSessionActive } from './middleware/auth.js';

/** Subprotocol the dashboard offers; the access token travels as a second one. */
export const WS_PROTOCOL = 'cloudsentinel.v1';
const TOKEN_PREFIX = 'bearer.';
/** Browser tabs one session may have open at once. */
const MAX_SOCKETS_PER_SESSION = 10;

/**
 * Reads the access token from the Sec-WebSocket-Protocol header. Browsers
 * cannot set an Authorization header on a WebSocket, and a ?token= query
 * string would end up in proxy and access logs.
 */
function tokenFromRequest(request) {
  const offered = String(request.headers['sec-websocket-protocol'] ?? '')
    .split(',')
    .map((p) => p.trim());
  const entry = offered.find((p) => p.startsWith(TOKEN_PREFIX));
  return entry ? entry.slice(TOKEN_PREFIX.length) : null;
}

function reject(socket, status, reason) {
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

/**
 * Attaches the event stream to the HTTP server.
 *
 * `resolveContainer(sessionId)` returns the container a session belongs to. A
 * normal server has one container for everybody; the public demo has one per
 * visitor, and a visitor only ever receives events from their own.
 */
export function initWebSocket(httpServer, containerOrResolver) {
  const resolveContainer = typeof containerOrResolver === 'function'
    ? containerOrResolver
    : () => containerOrResolver;
  /** container -> set of connected clients */
  const streams = new WeakMap();

  const wss = new WebSocketServer({
    noServer: true,
    // The stream is one-way; clients have nothing large to send.
    maxPayload: 4096,
    // Answer with the plain protocol name, never echo the token back.
    handleProtocols: (protocols) => (protocols.has(WS_PROTOCOL) ? WS_PROTOCOL : false),
  });

  // The event stream carries threat details and session activity, so it needs
  // the same signed-in, live session as the REST API. Previously any client
  // that could reach the port was accepted.
  httpServer.on('upgrade', (request, socket, head) => {
    // Not parsed with new URL(): it throws on targets like "//", and an error
    // thrown here would end the process.
    if ((request.url ?? '').split('?')[0] !== '/ws') return reject(socket, 404, 'Not Found');

    const token = tokenFromRequest(request);
    let user;
    try {
      if (!token) throw new Error('missing token');
      user = verifyToken(token);
    } catch {
      logger.warn('[WebSocket] Rejected connection without a valid access token');
      return reject(socket, 401, 'Unauthorized');
    }
    if (!isSessionActive(user.sid)) {
      logger.warn('[WebSocket] Rejected connection for an ended session');
      return reject(socket, 401, 'Unauthorized');
    }

    const container = resolveContainer(user.sid);
    if (!container) return reject(socket, 401, 'Unauthorized');

    const open = [...streamFor(container)].filter((client) => client.user.sid === user.sid).length;
    if (open >= MAX_SOCKETS_PER_SESSION) return reject(socket, 429, 'Too Many Requests');

    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.user = user;
      ws.container = container;
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    const { container } = ws;
    const clients = streamFor(container);
    clients.add(ws);
    logger.info(`[WebSocket] ${ws.user.username} connected (Active: ${clients.size})`);

    // The recipient address itself is not sent; the dashboard only needs to
    // know whether alerts have somewhere to go.
    ws.send(JSON.stringify({
      type: 'SYSTEM_INFO',
      payload: {
        message: 'Connected to the CloudSentinel event stream.',
        adminEmailConfigured: !!container.emailService.getAdminEmail(),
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

  function streamFor(container) {
    let clients = streams.get(container);
    if (!clients) {
      clients = new Set();
      streams.set(container, clients);
      wireBroadcasts(container, clients);
    }
    return clients;
  }

  const broadcastTo = (clients, data) => {
    const serialized = JSON.stringify(data);
    clients.forEach((client) => {
      // A session revoked or logged out after connecting stops receiving
      // events; its socket is closed with 4401 so the dashboard re-authenticates.
      if (!isSessionActive(client.user.sid)) {
        clients.delete(client);
        client.close(4401, 'Session ended');
        return;
      }
      if (client.readyState === 1) { // OPEN
        client.send(serialized);
      }
    });
  };

  // Wire a container's EventBus to its own clients' sockets.
  function wireBroadcasts(container, clients) {
    const broadcast = (data) => broadcastTo(clients, data);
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
  }

  /** Disconnects everyone watching a container that is being thrown away. */
  wss.closeStream = (container) => {
    streams.get(container)?.forEach((client) => client.close(4401, 'Session ended'));
    streams.delete(container);
  };

  logger.info('[WebSocket] Server integration fully wired to EventBus.');
  return wss;
}
