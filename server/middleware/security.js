import helmet from 'helmet';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';

const ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
];

/**
 * Browsers send an Origin header on same-origin POSTs too, so the page this
 * server itself serves (SERVE_WEB) must not be treated as a foreign site.
 */
function isSameOrigin(origin, req) {
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/** Other origins get no CORS headers, so their pages cannot read a response. */
export const corsMiddleware = cors((req, cb) => {
  const origin = req.headers.origin;
  cb(null, {
    origin: Boolean(origin) && (ALLOWED_ORIGINS.includes(origin) || isSameOrigin(origin, req)),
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
  // Stored in the audit trail, so a caller's own id must be short and plain.
  const given = req.headers['x-request-id'];
  req.id = /^[\w-]{1,64}$/.test(given ?? '') ? given : uuidv4();
  res.setHeader('X-Request-ID', req.id);
  res.setHeader('X-API-Version', '1.0.0');
  next();
}
