import { createServer } from 'http';
import { createContainer } from './server/container.js';
import { createApp } from './server/app.js';
import { initWebSocket } from './server/websocket.js';
import { startEngines } from './server/engines/index.js';
import { logger } from './server/middleware/logger.js';
import dotenv from 'dotenv';

dotenv.config();

const PORT = process.env.PORT || 3001;

async function startServer() {
  try {
    logger.info('[Server] Launching CloudSentinel Orchestration Core...');

    // 1. Initialize Dependency Injection Container
    const container = await createContainer({
      adminEmail: process.env.ADMIN_EMAIL,
      smtpHost: process.env.SMTP_HOST,
      smtpPort: process.env.SMTP_PORT,
      smtpUser: process.env.SMTP_USER,
      smtpPass: process.env.SMTP_PASS,
    });

    // 2. Build Express App and HTTP server
    const app = createApp(container);
    const httpServer = createServer(app);

    // 3. Attach WebSocket Server
    initWebSocket(httpServer, container);

    // 4. Start background engines
    startEngines(container);

    // 5. Start Listening
    httpServer.listen(PORT, () => {
      logger.info(`[Server] Core API listening on port ${PORT}`);
      logger.info(`[Server] Mount point: http://localhost:${PORT}/api/v1`);
    });

  } catch (err) {
    console.error('Fatal initialization error:', err);
    process.exit(1);
  }
}

startServer();
