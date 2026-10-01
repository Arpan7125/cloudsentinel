import fs from 'fs';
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
process.env.ADMIN_PASSWORD = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(18))).toString('base64url');
