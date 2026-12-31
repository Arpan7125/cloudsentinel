import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileTransports } from '../../middleware/logger.js';

describe('log files', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-logs-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('are written when the folder can be created', () => {
    const transports = fileTransports(path.join(dir, 'logs'));
    expect(transports).toHaveLength(2);
    transports.forEach((t) => t.close());
  });

  it('are skipped, not fatal, when the folder cannot be created', () => {
    const file = path.join(dir, 'a-file');
    fs.writeFileSync(file, '');
    expect(fileTransports(path.join(file, 'logs'))).toEqual([]);
  });

  it('are skipped when the folder exists but its files cannot be opened', () => {
    fs.writeFileSync(path.join(dir, 'cloudsentinel.log'), '', { mode: 0o444 });
    expect(fileTransports(dir)).toEqual([]);
  });
});
