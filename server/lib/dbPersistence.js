import fs from 'fs';
import path from 'path';

// On Windows a rename onto a file that another process has open (an antivirus
// scan, a backup copy in progress) fails briefly with EPERM/EBUSY. Retry a few
// times before giving up.
function renameWithRetry(fsImpl, from, to, attempts = 5) {
  for (let i = 1; ; i += 1) {
    try {
      fsImpl.renameSync(from, to);
      return;
    } catch (err) {
      if (i >= attempts || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * i);
    }
  }
}

/**
 * Writes `data` to `filePath` so that a reader (or a crash) can only ever see
 * the old file or the complete new one, never a half-written mix: the bytes go
 * to a temporary file in the same directory, are flushed to disk, and the temp
 * file is then renamed over the target. A rename within one directory is
 * atomic on the filesystems we run on (NTFS, ext4, overlayfs).
 */
export function writeFileAtomic(filePath, data, fsImpl = fs) {
  const dir = path.dirname(filePath);
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  let fd;
  try {
    fd = fsImpl.openSync(tmpPath, 'w', 0o600);
    // One write may take only part of the data (a nearly full disk does this
    // without an error), so carry on until every byte is in the file.
    for (let done = 0; done < data.length;) {
      done += fsImpl.writeSync(fd, data, done, data.length - done);
    }
    fsImpl.fsyncSync(fd);
    fsImpl.closeSync(fd);
    fd = undefined;
    renameWithRetry(fsImpl, tmpPath, filePath);
  } catch (err) {
    if (fd !== undefined) {
      try { fsImpl.closeSync(fd); } catch { /* already failing */ }
    }
    try { fsImpl.rmSync(tmpPath, { force: true }); } catch { /* best effort */ }
    throw err;
  }
}

/**
 * Batches database saves. sql.js keeps the whole database in memory and can
 * only persist it by exporting every page, so saving after each statement made
 * every write cost a full rewrite of the file.
 *
 * `schedule()` marks the database dirty and arranges one save `delayMs` later.
 * Further writes inside that window ride along with it rather than pushing it
 * back, so under constant load the file is still saved once per window and no
 * write waits longer than `delayMs` to reach disk. `flush()` saves now if
 * anything is pending; it is synchronous, so it is safe in an exit handler.
 */
export function createDbSaver({ filePath, exportDb, delayMs = 1000, fsImpl = fs, log = console }) {
  let timer = null;
  let dirty = false;
  let saves = 0;

  function writeNow() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!dirty) return false;
    dirty = false;
    try {
      writeFileAtomic(filePath, Buffer.from(exportDb()), fsImpl);
      saves += 1;
      return true;
    } catch (err) {
      // Keep the changes marked unsaved so the next write or flush retries.
      dirty = true;
      log.error?.('[DB] Failed to save database to disk:', err);
      return false;
    }
  }

  return {
    schedule() {
      dirty = true;
      if (timer) return;
      timer = setTimeout(writeNow, delayMs);
      // A pending save must not keep the process alive on its own; the exit
      // and signal handlers flush it instead.
      timer.unref?.();
    },
    flush: writeNow,
    get pending() {
      return dirty;
    },
    get saveCount() {
      return saves;
    },
  };
}
