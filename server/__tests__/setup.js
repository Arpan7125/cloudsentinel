import fs from 'fs';
import { randomBytes } from 'crypto';
import os from 'os';
import path from 'path';

/**
 * Every test worker gets its own empty database in the temp directory, so the
 * suite never reads from or writes to the real cloudsential.db.
 */
const dbPath = path.join(
  os.tmpdir(),
  `cloudsential-test-${process.pid}-${process.env.VITEST_POOL_ID ?? '0'}.db`
);
if (fs.existsSync(dbPath)) fs.rmSync(dbPath);

process.env.CLOUDSENTINEL_DB_PATH = dbPath;
// A fresh random password for the throwaway admin account. Always overridden,
// so a real ADMIN_PASSWORD from .env never appears in test traffic.
process.env.ADMIN_PASSWORD = randomBytes(18).toString('base64url');

// Token signing has no built-in fallback secret, so the suite supplies its own.
process.env.JWT_SECRET = randomBytes(32).toString('base64url');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('base64url');

// Tests sign in many times a minute from one address.
process.env.LOGIN_RATE_LIMIT = '1000';
