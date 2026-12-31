// Must be the first import. ES modules are evaluated before this file's body
// runs, so a dotenv.config() call further down came too late for any module
// that read process.env at import time.
import 'dotenv/config';
import { createServer } from 'http';
import { randomBytes } from 'crypto';
import { createContainer } from './server/container.js';
import { createApp } from './server/app.js';
import { initWebSocket } from './server/websocket.js';
import { startEngines } from './server/engines/index.js';
import { logger } from './server/middleware/logger.js';
import { flushDb, getDb } from './server/db.js';
import { scheduleBackups } from './server/lib/backup.js';
import { installShutdownHandlers } from './server/lib/shutdown.js';
import { withWeb } from './server/web.js';
import { DemoSandboxes } from './server/demo/DemoSandboxes.js';
import { createDemoApp } from './server/demo/app.js';

const PORT = process.env.PORT || 3001;
const DEMO_MODE = process.env.DEMO_MODE === 'true';
const SERVE_WEB = process.env.SERVE_WEB === 'true';
// How many reverse proxies stand in front of this server. Each adds one entry
// to X-Forwarded-For; trusting more than there are would let a visitor fake
// their address.
const TRUST_PROXY = trustedProxies(process.env.TRUST_PROXY_HOPS);

function trustedProxies(hops) {
  if (!hops) return 'loopback';
  if (/^[1-9]$/.test(hops)) return Number(hops);
  console.error('Fatal: TRUST_PROXY_HOPS must be a whole number from 1 to 9, or empty.');
  process.exit(1);
}

/** Public demo: a private, temporary copy per visitor. Nothing is stored. */
function startDemo() {
  // Copies do not survive a restart, so the keys need not either.
  process.env.JWT_SECRET = randomBytes(32).toString('base64url');
  process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('base64url');

  const sandboxes = new DemoSandboxes({ trustProxy: TRUST_PROXY });
  const app = createDemoApp(sandboxes, { trustProxy: TRUST_PROXY });
  const httpServer = createServer(SERVE_WEB ? withWeb(app) : app);
  const wss = initWebSocket(httpServer, (sid) => sandboxes.get(sid)?.container);
  sandboxes.onDispose = (container) => wss.closeStream(container);
  sandboxes.startSweeping();
  httpServer.listen(PORT, () => logger.info(`[Server] Public demo listening on port ${PORT}`));
}

async function startServer() {
  try {
    if (DEMO_MODE) {
      startDemo();
      return;
    }

    logger.info('[Server] Launching CloudSentinel Orchestration Core...');

    // Tokens and stored TOTP secrets are keyed on JWT_SECRET. Refuse to start
    // without it rather than run on a guessable default.
    if (!process.env.JWT_SECRET) {
      console.error('Fatal: JWT_SECRET is not set. Add a long random value to .env and restart.');
      process.exit(1);
    }
    if (!process.env.JWT_REFRESH_SECRET) {
      logger.warn('[Server] JWT_REFRESH_SECRET is not set; refresh tokens will be signed with JWT_SECRET.');
    }

    // 1. Initialize Dependency Injection Container
    const container = await createContainer({
      adminEmail: process.env.ADMIN_EMAIL,
      smtpHost: process.env.SMTP_HOST,
      smtpPort: process.env.SMTP_PORT,
      smtpUser: process.env.SMTP_USER,
      smtpPass: process.env.SMTP_PASS,
    });

    // 2. Build Express App and HTTP server
    const app = createApp(container, { trustProxy: TRUST_PROXY });
    const httpServer = createServer(SERVE_WEB ? withWeb(app) : app);

    // 3. Attach WebSocket Server. Upgraded sockets leave the HTTP server's
    // connection tracking, so keep our own list to close them on shutdown.
    const upgradedSockets = new Set();
    httpServer.on('upgrade', (_req, socket) => {
      upgradedSockets.add(socket);
      socket.once('close', () => upgradedSockets.delete(socket));
    });
    initWebSocket(httpServer, container);

    // 4. Start background engines and the backup schedule
    startEngines(container);
    const stopBackups = scheduleBackups({ exportDb: () => getDb().export(), log: logger });

    // A clean stop (Ctrl+C, docker stop) finishes in-flight requests and
    // writes any database changes still waiting in the save window.
    installShutdownHandlers({
      log: logger,
      steps: [
        ['stop engines', () => Object.values(container.engines).forEach((e) => e.stop?.())],
        ['stop backups', stopBackups],
        ['close server', () => new Promise((resolve) => {
          httpServer.close(() => resolve());
          // Idle keep-alive sockets and open WebSockets would hold close()
          // open. Requests in flight get a few seconds to finish.
          httpServer.closeIdleConnections();
          for (const socket of upgradedSockets) socket.destroy();
          setTimeout(() => httpServer.closeAllConnections(), 3000).unref();
        })],
        ['flush database', () => { flushDb(); }],
      ],
    });

    // 5. Start Listening
    httpServer.listen(PORT, () => {
      logger.info(`[Server] Core API listening on port ${PORT}`);
      logger.info(`[Server] Mount point: http://localhost:${PORT}/api/v1`);
      if (SERVE_WEB) logger.info(`[Server] Dashboard: http://localhost:${PORT}/`);
    });

  } catch (err) {
    console.error('Fatal initialization error:', err);
    process.exit(1);
  }
}

startServer();
