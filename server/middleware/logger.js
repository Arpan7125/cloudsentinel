import winston from 'winston';
import morgan from 'morgan';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const logDir = path.resolve(__dirname, '..', '..', 'logs');

/**
 * Log files in `dir`, or none if it cannot be written to: a host with a
 * read-only disk still runs, and logs to the console only.
 */
export function fileTransports(dir) {
  const combined = path.join(dir, 'cloudsentinel.log');
  const errors = path.join(dir, 'error.log');
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const file of [combined, errors]) fs.closeSync(fs.openSync(file, 'a'));
  } catch (err) {
    console.warn(`[Logger] Cannot write to ${dir} (${err.code}); logging to the console only.`);
    return [];
  }
  return [
    new winston.transports.File({
      filename: combined,
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 5,
    }),
    new winston.transports.File({
      filename: errors,
      level: 'error',
      maxsize: 10 * 1024 * 1024,
      maxFiles: 3,
    }),
  ];
}

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          const metaStr = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
          return `${timestamp} [${level}] ${message}${metaStr}`;
        })
      ),
    }),
    ...fileTransports(logDir),
  ],
});

// Morgan HTTP logger — attaches requestId if present
// Logged URLs never include a shared secret passed as ?token= (GCP Pub/Sub
// push cannot send custom headers, so its endpoint URL carries the secret).
morgan.token('safe-url', (req) => req.originalUrl.replace(/([?&]token=)[^&]*/gi, '$1[redacted]'));

export const httpLogger = morgan(
  ':method :safe-url :status :res[content-length]b - :response-time ms :req[x-request-id]',
  {
    stream: { write: (msg) => logger.http(msg.trim()) },
    skip: (req) => req.url === '/api/v1/health', // don't log health pings
  }
);
