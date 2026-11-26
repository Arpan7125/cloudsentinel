import fs from 'fs';
import path from 'path';
import { writeFileAtomic } from './dbPersistence.js';

/**
 * Database backups: timestamped copies in a backups folder, newest N kept.
 *
 * Configuration (all optional):
 *   CLOUDSENTINEL_BACKUP_DIR             folder for backups (default: ./backups)
 *   CLOUDSENTINEL_BACKUP_KEEP            how many to keep (default: 7)
 *   CLOUDSENTINEL_BACKUP_INTERVAL_HOURS  hours between scheduled backups
 *                                        (default: 24; 0 turns the schedule off)
 */
const PREFIX = 'cloudsential-';
const SUFFIX = '.db';
// cloudsential-20261113T094512Z.db: sorts by name in time order.
const NAME_RE = /^cloudsential-\d{8}T\d{6}(?:\d{3})?Z\.db$/;

export function backupConfig(env = process.env, cwd = process.cwd()) {
  const num = (value, fallback) => {
    if (value === undefined || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  return {
    dir: path.resolve(cwd, env.CLOUDSENTINEL_BACKUP_DIR || 'backups'),
    keep: Math.max(1, Math.floor(num(env.CLOUDSENTINEL_BACKUP_KEEP, 7))),
    intervalHours: num(env.CLOUDSENTINEL_BACKUP_INTERVAL_HOURS, 24),
  };
}

function stamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.(\d{3})Z$/, '$1Z');
}

/** Backups in `dir`, newest first. */
export function listBackups(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => NAME_RE.test(name))
    .sort()
    .reverse()
    .map((name) => path.join(dir, name));
}

/** Deletes all but the newest `keep` backups. Returns the deleted paths. */
export function pruneBackups(dir, keep) {
  const removed = listBackups(dir).slice(keep);
  for (const file of removed) fs.rmSync(file, { force: true });
  return removed;
}

/**
 * Writes `data` (the exported database bytes) as a new backup, atomically,
 * then prunes old ones. Returns the new backup's path.
 */
export function writeBackup(data, { dir, keep, now = new Date() }) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${PREFIX}${stamp(now)}${SUFFIX}`);
  writeFileAtomic(file, Buffer.from(data));
  pruneBackups(dir, keep);
  return file;
}

/** Age in hours of the newest backup, or Infinity if there is none. */
export function newestBackupAgeHours(dir, now = Date.now()) {
  const [newest] = listBackups(dir);
  if (!newest) return Infinity;
  return (now - fs.statSync(newest).mtimeMs) / 3_600_000;
}

/**
 * Takes a backup whenever the newest one is older than the interval. Checked
 * at start-up and then hourly, so a server restarted more often than the
 * interval still gets its daily backup. Returns a stop function.
 */
export function scheduleBackups({ exportDb, config = backupConfig(), log = console, checkEveryMs = 3_600_000 }) {
  if (!config.intervalHours) {
    log.info?.('[Backup] Scheduled backups are off (CLOUDSENTINEL_BACKUP_INTERVAL_HOURS=0).');
    return () => {};
  }
  const check = () => {
    try {
      if (newestBackupAgeHours(config.dir) < config.intervalHours) return;
      const file = writeBackup(exportDb(), config);
      log.info?.(`[Backup] Database backed up to ${file}`);
    } catch (err) {
      log.error?.('[Backup] Scheduled backup failed:', err);
    }
  };
  check();
  const timer = setInterval(check, checkEveryMs);
  timer.unref?.();
  log.info?.(`[Backup] Every ${config.intervalHours}h to ${config.dir}, keeping ${config.keep}.`);
  return () => clearInterval(timer);
}
