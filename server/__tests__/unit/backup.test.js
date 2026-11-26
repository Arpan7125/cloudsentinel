import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backupConfig, listBackups, newestBackupAgeHours, pruneBackups, scheduleBackups, writeBackup,
} from '../../lib/backup.js';

let dir;
const silent = { error: () => {}, info: () => {} };

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-backup-'));
});

afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

const at = (iso) => new Date(iso);

describe('backups', () => {
  it('reads its settings from the environment, with defaults', () => {
    expect(backupConfig({}, '/app')).toEqual({ dir: path.resolve('/app', 'backups'), keep: 7, intervalHours: 24 });
    expect(backupConfig({
      CLOUDSENTINEL_BACKUP_DIR: '/data/backups',
      CLOUDSENTINEL_BACKUP_KEEP: '3',
      CLOUDSENTINEL_BACKUP_INTERVAL_HOURS: '0',
    }, '/app')).toEqual({ dir: path.resolve('/data/backups'), keep: 3, intervalHours: 0 });
    // Nonsense falls back to the default instead of disabling backups.
    expect(backupConfig({ CLOUDSENTINEL_BACKUP_KEEP: 'lots' }, '/app').keep).toBe(7);
  });

  it('writes timestamped copies and keeps only the newest N', () => {
    const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'];
    for (const d of days) writeBackup(Buffer.from(d), { dir, keep: 2, now: at(`${d}T03:00:00.000Z`) });

    const kept = listBackups(dir);
    expect(kept.map((f) => path.basename(f))).toEqual([
      'cloudsential-20261104T030000000Z.db',
      'cloudsential-20261103T030000000Z.db',
    ]);
    expect(fs.readFileSync(kept[0], 'utf8')).toBe('2026-11-04');
  });

  it('never deletes files it did not create', () => {
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'keep me');
    fs.writeFileSync(path.join(dir, 'cloudsential.db'), 'keep me too');
    writeBackup(Buffer.from('a'), { dir, keep: 1, now: at('2026-11-01T00:00:00Z') });
    writeBackup(Buffer.from('b'), { dir, keep: 1, now: at('2026-11-02T00:00:00Z') });
    expect(pruneBackups(dir, 1)).toEqual([]);
    expect(fs.readdirSync(dir).sort()).toEqual([
      'cloudsential-20261102T000000000Z.db', 'cloudsential.db', 'notes.txt',
    ]);
  });

  it('backs up at start-up when the newest backup is too old, then not again until due', () => {
    vi.useFakeTimers();
    let n = 0;
    const exportDb = vi.fn(() => Buffer.from(`snapshot ${++n}`));
    const config = { dir, keep: 5, intervalHours: 24 };

    expect(newestBackupAgeHours(dir)).toBe(Infinity);
    const stop = scheduleBackups({ exportDb, config, log: silent, checkEveryMs: 60_000 });
    expect(exportDb).toHaveBeenCalledTimes(1);

    // Hourly checks inside the interval find a fresh backup and do nothing.
    vi.advanceTimersByTime(5 * 60_000);
    expect(exportDb).toHaveBeenCalledTimes(1);
    stop();
  });

  it('can be turned off', () => {
    const exportDb = vi.fn();
    scheduleBackups({ exportDb, config: { dir, keep: 5, intervalHours: 0 }, log: silent })();
    expect(exportDb).not.toHaveBeenCalled();
  });
});
