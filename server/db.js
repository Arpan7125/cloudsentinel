import initSqlJs from 'sql.js';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { createDbSaver } from './lib/dbPersistence.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// CLOUDSENTINEL_DB_PATH lets the test suite run against a throwaway file.
// Without it, tests would write login attempts and ingested threats into the
// real database.
export const DB_PATH = process.env.CLOUDSENTINEL_DB_PATH
  ? path.resolve(process.env.CLOUDSENTINEL_DB_PATH)
  : path.resolve(__dirname, '..', 'cloudsential.db');

// Longest a write waits in memory before it reaches disk. Writes inside the
// window share one save. A graceful shutdown flushes whatever is pending.
const SAVE_DELAY_MS = Math.max(0, Number(process.env.CLOUDSENTINEL_DB_SAVE_DELAY_MS ?? 1000) || 0);

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  username    TEXT NOT NULL UNIQUE,
  email       TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'Viewer' CHECK(role IN ('Admin','Analyst','Viewer')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS trust_sessions (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  user_id        TEXT NOT NULL REFERENCES users(id),
  username       TEXT NOT NULL,
  email          TEXT NOT NULL,
  ip_address     TEXT NOT NULL,
  location       TEXT NOT NULL,
  device_status  TEXT NOT NULL DEFAULT 'compliant' CHECK(device_status IN ('compliant','non-compliant')),
  mfa_status     TEXT NOT NULL DEFAULT 'verified' CHECK(mfa_status IN ('verified','skipped','none')),
  mfa_method     TEXT NOT NULL DEFAULT 'TOTP',
  role           TEXT NOT NULL DEFAULT 'Viewer',
  edr_active     INTEGER NOT NULL DEFAULT 1,
  disk_encrypted INTEGER NOT NULL DEFAULT 1,
  os_patch       TEXT NOT NULL DEFAULT 'current',
  network_segment TEXT NOT NULL DEFAULT 'vpc',
  ip_reputation  TEXT NOT NULL DEFAULT 'clean',
  geo_velocity   REAL NOT NULL DEFAULT 0,
  login_hour     INTEGER NOT NULL DEFAULT 10,
  trust_score    REAL NOT NULL DEFAULT 75,
  score_identity REAL NOT NULL DEFAULT 80,
  score_device   REAL NOT NULL DEFAULT 80,
  score_behavior REAL NOT NULL DEFAULT 80,
  score_network  REAL NOT NULL DEFAULT 80,
  status         TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS tee_workloads (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  name                TEXT NOT NULL,
  type                TEXT NOT NULL DEFAULT 'enclave' CHECK(type IN ('enclave','vm','container')),
  provider            TEXT NOT NULL DEFAULT 'intel-sgx' CHECK(provider IN ('aws','gcp','azure','intel-sgx')),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('running','stopped','failed','attested','pending')),
  attestation_status  TEXT NOT NULL DEFAULT 'pending' CHECK(attestation_status IN ('valid','fail','pending')),
  golden_hash         TEXT NOT NULL,
  current_hash        TEXT NOT NULL,
  attestation_health  REAL NOT NULL DEFAULT 95,
  cpu_usage           REAL NOT NULL DEFAULT 25,
  memory_usage        REAL NOT NULL DEFAULT 40,
  last_attested       TEXT,
  next_check          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS pqc_services (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  name                TEXT NOT NULL,
  short_name          TEXT NOT NULL,
  type                TEXT NOT NULL CHECK(type IN ('kem','signature','hash')),
  nist_status         TEXT NOT NULL CHECK(nist_status IN ('standardized','selected','candidate','alternate')),
  deployment_status   TEXT NOT NULL DEFAULT 'planned' CHECK(deployment_status IN ('deployed','testing','planned','deprecated')),
  migration_progress  REAL NOT NULL DEFAULT 0,
  affected_systems    INTEGER NOT NULL DEFAULT 0,
  key_size            TEXT NOT NULL,
  security_level      INTEGER NOT NULL DEFAULT 3 CHECK(security_level IN (1,2,3,4,5)),
  data_sensitivity    REAL NOT NULL DEFAULT 5,
  retention_years     REAL NOT NULL DEFAULT 5,
  quantum_timeline    REAL NOT NULL DEFAULT 10,
  description         TEXT NOT NULL DEFAULT '',
  last_audited        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS pqc_migration_tasks (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  system_name       TEXT NOT NULL,
  current_algorithm TEXT NOT NULL,
  target_algorithm  TEXT NOT NULL,
  progress          REAL NOT NULL DEFAULT 0,
  due_date          TEXT NOT NULL,
  priority          TEXT NOT NULL DEFAULT 'medium' CHECK(priority IN ('critical','high','medium','low')),
  owner             TEXT NOT NULL,
  service_id        TEXT REFERENCES pqc_services(id)
);

CREATE TABLE IF NOT EXISTS compliance_controls (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  control_id      TEXT NOT NULL,
  control_name    TEXT NOT NULL,
  category        TEXT NOT NULL,
  framework       TEXT NOT NULL CHECK(framework IN ('soc2','iso27001','pci-dss','hipaa')),
  status          TEXT NOT NULL DEFAULT 'compliant' CHECK(status IN ('compliant','non-compliant','partial','not-applicable')),
  score           REAL NOT NULL DEFAULT 80,
  max_score       REAL NOT NULL DEFAULT 100,
  last_assessed   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  evidence        TEXT NOT NULL DEFAULT '',
  remediation_due TEXT
);

CREATE TABLE IF NOT EXISTS zta_policies (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  name                TEXT NOT NULL,
  description         TEXT NOT NULL,
  type                TEXT NOT NULL CHECK(type IN ('network','identity','device','data','workload')),
  status              TEXT NOT NULL DEFAULT 'enabled' CHECK(status IN ('enabled','disabled','pending')),
  enforcement_mode    TEXT NOT NULL DEFAULT 'enforce' CHECK(enforcement_mode IN ('enforce','monitor','disabled')),
  affected_resources  INTEGER NOT NULL DEFAULT 0,
  last_evaluated      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  rule_count          INTEGER NOT NULL DEFAULT 3,
  violations          INTEGER NOT NULL DEFAULT 0,
  rego_policy         TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS threats (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  title             TEXT NOT NULL,
  description       TEXT NOT NULL,
  severity          TEXT NOT NULL CHECK(severity IN ('critical','high','medium','low','info')),
  status            TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','investigating','resolved','dismissed')),
  -- Nullable throughout: a source event that does not report an IP, a protocol,
  -- or a risk score must store NULL and render as "not reported". Defaults here
  -- would put invented values behind a security record.
  source_ip         TEXT,
  destination_ip    TEXT,
  protocol          TEXT,
  category          TEXT NOT NULL,
  mitre_tactic      TEXT,
  risk_score        REAL,
  -- Geolocation is NULL unless the source event actually carried it. A 0/0
  -- default would render as a real point off the coast of Africa, so absent
  -- coordinates must stay absent.
  lat               REAL,
  lng               REAL,
  region            TEXT,
  country           TEXT,
  trust_score       REAL,
  -- Which ingestion path produced this row: 'aws-guardduty', 'gcp-pubsub', or 'manual'.
  source            TEXT NOT NULL DEFAULT 'manual',
  target_workload   TEXT,
  affected_resources TEXT NOT NULL DEFAULT '[]',
  detected_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at       TEXT
);

CREATE TABLE IF NOT EXISTS anomaly_predictions (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  timestamp         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  threat_type       TEXT NOT NULL,
  predicted_severity TEXT NOT NULL CHECK(predicted_severity IN ('Low','Medium','High')),
  confidence        REAL NOT NULL,
  actual_outcome    TEXT NOT NULL DEFAULT 'Pending' CHECK(actual_outcome IN ('Matched','Mismatched','Pending')),
  -- Identifies the rule set that produced the finding. There is no trained
  -- model here, so this is a scorer version, not a model version.
  scorer_version    TEXT NOT NULL DEFAULT 'heuristic-1',
  action_taken      TEXT NOT NULL DEFAULT 'ALLOW',
  network_score     REAL NOT NULL DEFAULT 0.5,
  identity_score    REAL NOT NULL DEFAULT 0.5,
  data_score        REAL NOT NULL DEFAULT 0.5
);

CREATE TABLE IF NOT EXISTS attestation_records (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  resource_name     TEXT NOT NULL,
  resource_type     TEXT NOT NULL,
  provider          TEXT NOT NULL CHECK(provider IN ('aws','gcp','azure','on-prem')),
  status            TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pass','fail','pending','skip')),
  control_id        TEXT NOT NULL,
  control_name      TEXT NOT NULL,
  last_checked      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  next_check        TEXT NOT NULL,
  evidence          TEXT,
  remediation_steps TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  timestamp   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  outcome     TEXT NOT NULL DEFAULT 'SUCCESS' CHECK(outcome IN ('SUCCESS','FAILURE')),
  ip_address  TEXT,
  request_id  TEXT,
  meta        TEXT NOT NULL DEFAULT '{}'
);
`;

/**
 * Creates the initial administrator account so the dashboard can be logged into.
 *
 * This is the only row this module ever writes. It is a real account with a real
 * bcrypt hash, not sample telemetry: every domain table (threats, sessions,
 * workloads, PQC services, policies, compliance controls, attestation records)
 * starts empty and only fills up from genuine ingestion or a real engine run.
 */
async function bootstrapAdminUser(db) {
  const username = process.env.ADMIN_USERNAME || 'admin';
  const email = process.env.ADMIN_EMAIL || 'admin@cloudsentinel.local';
  const password = process.env.ADMIN_PASSWORD;

  if (!password) {
    console.warn(
      '[DB] ADMIN_PASSWORD is not set. No administrator account was created and login '
      + 'will not be possible. Set ADMIN_PASSWORD in .env and delete cloudsential.db to retry.'
    );
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  db.run(
    'INSERT INTO users (username, email, password_hash, role) VALUES (?,?,?,?)',
    [username, email, passwordHash, 'Admin']
  );
  console.log(`[DB] Administrator account created for "${username}".`);
}


let _saver = null;

/** Marks the database changed; the saver writes it out within SAVE_DELAY_MS. */
function saveDb() {
  _saver?.schedule();
}

/**
 * Writes any pending changes to disk now. Synchronous, so it is safe to call
 * from an exit handler. Returns true if a save was made.
 */
export function flushDb() {
  return _saver ? _saver.flush() : false;
}

// sql.js Database wrapper object to expose a consistent synchronous API similar to better-sqlite3
class SqlJsDatabaseWrapper {
  /** `persist: false` keeps the database in memory only (see createMemoryDb). */
  constructor(dbInstance, { persist = true } = {}) {
    this.db = dbInstance;
    this.persist = persist;
  }

  save() {
    if (this.persist) saveDb();
  }

  close() {
    this.db.close();
  }

  run(sql, params = []) {
    this.db.run(sql, params);
    // Read before saving: exporting the database resets this counter.
    const changes = this.db.getRowsModified();
    this.save();
    return { changes };
  }

  prepare(sql) {
    const db = this.db;
    return {
      all: (...params) => {
        const stmt = db.prepare(sql);
        try {
          stmt.bind(params);
          const rows = [];
          while (stmt.step()) rows.push(stmt.getAsObject());
          return rows;
        } finally {
          stmt.free();
        }
      },
      get: (...params) => {
        const stmt = db.prepare(sql);
        try {
          stmt.bind(params);
          return stmt.step() ? stmt.getAsObject() : null;
        } finally {
          stmt.free();
        }
      },
      run: (...params) => {
        return this.run(sql, params);
      }
    };
  }

  exec(sql) {
    this.db.run(sql);
    this.save();
  }

  export() {
    return this.db.export();
  }
}

/**
 * Additive schema migrations. Each entry adds a nullable column if it is
 * missing, so existing databases upgrade in place without losing data.
 */
const COLUMN_MIGRATIONS = [
  // TOTP second factor. The secret is stored encrypted (see lib/totp.js).
  ['users', 'totp_secret', 'TEXT'],
  ['users', 'totp_enabled', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'totp_last_step', 'INTEGER'],
  // Who reported a session's device posture, and when. Null means no device
  // agent has reported, so the posture fields are unverified.
  ['trust_sessions', 'posture_source', 'TEXT'],
  ['trust_sessions', 'posture_hostname', 'TEXT'],
  ['trust_sessions', 'posture_reported_at', 'TEXT'],
  // Google account linked for "Sign in with Google": the OpenID subject id is
  // what sign-in matches; the email is kept only to show which account it is.
  ['users', 'google_sub', 'TEXT'],
  ['users', 'google_email', 'TEXT'],
];

// `save: false` (in-memory demo databases) only silences the log lines; the
// caller decides when to save, using the returned "changed" flag.
function migrate(dbInstance, { save = true } = {}) {
  let changed = false;
  for (const [table, column, type] of COLUMN_MIGRATIONS) {
    const info = dbInstance.exec(`PRAGMA table_info(${table})`)[0];
    const columns = info ? info.values.map((row) => row[1]) : [];
    if (!columns.includes(column)) {
      dbInstance.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      if (save) console.log(`[DB] Migration: added ${table}.${column}`);
      changed = true;
    }
  }
  // One-time 2FA recovery codes, stored as keyed hashes (see lib/totp.js).
  // Created here rather than in SCHEMA_SQL so existing databases get it too.
  dbInstance.run(`CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    user_id    TEXT NOT NULL REFERENCES users(id),
    code_hash  TEXT NOT NULL,
    used_at    TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`);
  dbInstance.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_mfa_recovery_hash ON mfa_recovery_codes(user_id, code_hash)');
  // One Google account can be linked to at most one user. SQLite allows many
  // NULLs in a unique index, so unlinked users are unaffected.
  dbInstance.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub)');
  return changed;
}

/**
 * A new, empty database held in memory and never written to disk. The public
 * demo gives one to each visitor (see demo/DemoSandboxes.js).
 */
export async function createMemoryDb() {
  const SQL = await initSqlJs();
  const dbInstance = new SQL.Database();
  dbInstance.run(SCHEMA_SQL);
  migrate(dbInstance, { save: false });
  return new SqlJsDatabaseWrapper(dbInstance, { persist: false });
}

let _db = null;

export async function initDb() {
  if (_db) return _db;

  const SQL = await initSqlJs();
  let dbInstance;

  const isNew = !fs.existsSync(DB_PATH);
  if (isNew) {
    console.log('[DB] Creating new database with empty tables...');
    dbInstance = new SQL.Database();
    dbInstance.run(SCHEMA_SQL);
  } else {
    console.log(`[DB] Loading existing database from ${DB_PATH}`);
    dbInstance = new SQL.Database(fs.readFileSync(DB_PATH));
  }
  _saver = createDbSaver({
    filePath: DB_PATH,
    exportDb: () => dbInstance.export(),
    delayMs: SAVE_DELAY_MS,
  });
  const migrated = migrate(dbInstance);
  _db = new SqlJsDatabaseWrapper(dbInstance);
  if (isNew) await bootstrapAdminUser(_db);
  // A new or upgraded database is written straight away, not on the timer.
  if (isNew || migrated) {
    saveDb();
    flushDb();
  }
  // Last chance for anything still pending, whatever the reason for exiting.
  // The signal handlers in server.js flush earlier, on a graceful shutdown.
  process.once('exit', flushDb);

  console.log(`[DB] SQLite (sql.js Wasm) ready.`);
  return _db;
}

export function getDb() {
  if (!_db) throw new Error('Database not initialized. Call initDb() first.');
  return _db;
}
