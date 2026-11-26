import helmet from 'helmet';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
];

// Extra origins allowed to call the API with credentials, comma-separated.
// Only needed when the dashboard is served from a different origin than the
// API; `npm start` and the Docker image serve both from one origin.
const extraOrigins = () => (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// A request whose Origin names the host it was sent to comes from the
// dashboard this server itself serves (npm start / Docker), not from another
// site, so it is allowed without listing the deployment's hostname.
function isSameOrigin(origin, req) {
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export const corsMiddleware = cors((req, cb) => {
  const origin = req.headers.origin;
  const allowed = !origin
    || DEV_ORIGINS.includes(origin)
    || extraOrigins().includes(origin)
    || isSameOrigin(origin, req);
  if (!allowed) return cb(new Error(`CORS: origin ${origin} not allowed`));
  cb(null, {
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    exposedHeaders: ['X-Request-ID', 'X-API-Version'],
  });
});

export const helmetMiddleware = helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
});

export function requestId(req, res, next) {
  req.id = req.headers['x-request-id'] || uuidv4();
  res.setHeader('X-Request-ID', req.id);
  res.setHeader('X-API-Version', '1.0.0');
  next();
}
