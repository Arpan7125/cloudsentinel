import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDbSaver, writeFileAtomic } from '../../lib/dbPersistence.js';
import { installShutdownHandlers } from '../../lib/shutdown.js';

let dir;
let file;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-dbsave-'));
  file = path.join(dir, 'test.db');
});

afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

const silent = { error: () => {}, info: () => {} };

describe('createDbSaver', () => {
  it('batches many writes inside the window into one save', () => {
    vi.useFakeTimers();
    let version = 0;
    const exportDb = vi.fn(() => Buffer.from(`v${version}`));
    const saver = createDbSaver({ filePath: file, exportDb, delayMs: 1000, log: silent });

    for (let i = 1; i <= 50; i += 1) {
      version = i;
      saver.schedule();
    }
    expect(fs.existsSync(file)).toBe(false);
    expect(saver.pending).toBe(true);

    vi.advanceTimersByTime(999);
    expect(exportDb).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(exportDb).toHaveBeenCalledTimes(1);
    expect(saver.saveCount).toBe(1);
    expect(saver.pending).toBe(false);
    // The save captures the latest state, not the state when it was scheduled.
    expect(fs.readFileSync(file, 'utf8')).toBe('v50');
  });

  it('does not push the save back while writes keep arriving', () => {
    vi.useFakeTimers();
    const exportDb = vi.fn(() => Buffer.from('x'));
    const saver = createDbSaver({ filePath: file, exportDb, delayMs: 1000, log: silent });

    // A write every 100 ms for 3 s: still one save per second, not zero.
    for (let t = 0; t < 3000; t += 100) {
      saver.schedule();
      vi.advanceTimersByTime(100);
    }
    expect(saver.saveCount).toBe(3);
  });

  it('flush() writes pending changes immediately and cancels the timer', () => {
    vi.useFakeTimers();
    const exportDb = vi.fn(() => Buffer.from('flushed'));
    const saver = createDbSaver({ filePath: file, exportDb, delayMs: 1000, log: silent });

    saver.schedule();
    expect(saver.flush()).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe('flushed');

    vi.advanceTimersByTime(5000);
    expect(exportDb).toHaveBeenCalledTimes(1);
  });

  it('flush() with nothing pending does not write', () => {
    const exportDb = vi.fn(() => Buffer.from('x'));
    const saver = createDbSaver({ filePath: file, exportDb, log: silent });
    expect(saver.flush()).toBe(false);
    expect(exportDb).not.toHaveBeenCalled();
    expect(fs.existsSync(file)).toBe(false);
  });

  it('keeps changes pending after a failed save so the next flush retries', () => {
    let fail = true;
    const exportDb = () => {
      if (fail) throw new Error('disk full');
      return Buffer.from('ok');
    };
    const saver = createDbSaver({ filePath: file, exportDb, log: silent });
    saver.schedule();
    expect(saver.flush()).toBe(false);
    expect(saver.pending).toBe(true);

    fail = false;
    expect(saver.flush()).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe('ok');
  });
});

describe('writeFileAtomic', () => {
  it('replaces the file and leaves no temp file behind', () => {
    fs.writeFileSync(file, 'old');
    writeFileAtomic(file, Buffer.from('new'));
    expect(fs.readFileSync(file, 'utf8')).toBe('new');
    expect(fs.readdirSync(dir)).toEqual(['test.db']);
  });

  it('never writes to the target directly: it renames a complete temp file over it', () => {
    const calls = [];
    const spyFs = {
      ...fs,
      openSync: (p, ...rest) => { calls.push(['open', p]); return fs.openSync(p, ...rest); },
      renameSync: (from, to) => { calls.push(['rename', from, to]); return fs.renameSync(from, to); },
    };
    writeFileAtomic(file, Buffer.from('data'), spyFs);

    const [open, rename] = calls;
    expect(open[1]).not.toBe(file);
    expect(path.dirname(open[1])).toBe(dir);
    expect(rename).toEqual(['rename', open[1], file]);
  });

  it('leaves the old file intact if the write fails part-way', () => {
    fs.writeFileSync(file, 'original database');
    const failingFs = {
      ...fs,
      writeSync: (fd) => {
        fs.writeSync(fd, 'half-writ');
        throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
      },
    };
    expect(() => writeFileAtomic(file, Buffer.from('new database contents'), failingFs)).toThrow(/ENOSPC/);
    expect(fs.readFileSync(file, 'utf8')).toBe('original database');
    expect(fs.readdirSync(dir)).toEqual(['test.db']);
  });

  it('finishes the file when the disk takes only part of a write', () => {
    const shortFs = {
      ...fs,
      writeSync: (fd, data, offset = 0, length = data.length) => fs.writeSync(fd, data, offset, Math.min(length, 4)),
    };
    writeFileAtomic(file, Buffer.from('complete database'), shortFs);
    expect(fs.readFileSync(file, 'utf8')).toBe('complete database');
  });

  it('retries a rename that Windows briefly refuses', () => {
    let refusals = 2;
    const flakyFs = {
      ...fs,
      renameSync: (from, to) => {
        if (refusals-- > 0) throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
        return fs.renameSync(from, to);
      },
    };
    writeFileAtomic(file, Buffer.from('eventually'), flakyFs);
    expect(fs.readFileSync(file, 'utf8')).toBe('eventually');
  });
});

describe('installShutdownHandlers', () => {
  it('runs every step in order on SIGTERM, flushing the pending save, then exits 0', async () => {
    vi.useFakeTimers();
    const saver = createDbSaver({ filePath: file, exportDb: () => Buffer.from('final'), delayMs: 1000, log: silent });
    saver.schedule();

    const order = [];
    const listeners = {};
    const proc = { on: (sig, fn) => { listeners[sig] = fn; } };
    const exit = vi.fn();
    installShutdownHandlers({
      proc,
      exit,
      log: silent,
      steps: [
        ['close server', async () => { order.push('close'); }],
        ['flush database', () => { order.push('flush'); saver.flush(); }],
      ],
    });
    expect(Object.keys(listeners).sort()).toEqual(['SIGINT', 'SIGTERM']);

    await listeners.SIGTERM();
    expect(order).toEqual(['close', 'flush']);
    // Written at shutdown, well before the 1 s save window would have elapsed.
    expect(fs.readFileSync(file, 'utf8')).toBe('final');
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('still flushes when an earlier step fails, and exits 1', async () => {
    const exit = vi.fn();
    const flush = vi.fn();
    const shutdown = installShutdownHandlers({
      proc: { on: () => {} },
      exit,
      log: silent,
      steps: [
        ['close server', () => { throw new Error('boom'); }],
        ['flush database', flush],
      ],
    });
    await shutdown('SIGINT');
    expect(flush).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('ignores a second signal while already shutting down', async () => {
    const exit = vi.fn();
    const step = vi.fn();
    const shutdown = installShutdownHandlers({ proc: { on: () => {} }, exit, log: silent, steps: [['s', step]] });
    await Promise.all([shutdown('SIGINT'), shutdown('SIGINT')]);
    expect(step).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
