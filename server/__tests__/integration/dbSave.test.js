import fs from 'fs';
import initSqlJs from 'sql.js';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * The real database module, against the throwaway file from setup.js: writes
 * are held in memory for the save window instead of rewriting the file each
 * time, reads see them at once, and flushDb() puts them on disk.
 */
describe('database saves', () => {
  let db;
  let flushDb;
  let createMemoryDb;
  const dbPath = process.env.CLOUDSENTINEL_DB_PATH;

  const readFromDisk = async (sql) => {
    const SQL = await initSqlJs();
    const disk = new SQL.Database(fs.readFileSync(dbPath));
    try {
      return disk.exec(sql)[0]?.values ?? [];
    } finally {
      disk.close();
    }
  };

  beforeAll(async () => {
    // A long window, so the assertions below cannot race the timer.
    process.env.CLOUDSENTINEL_DB_SAVE_DELAY_MS = '60000';
    const mod = await import('../../db.js');
    flushDb = mod.flushDb;
    createMemoryDb = mod.createMemoryDb;
    db = await mod.initDb();
  });

  it('creates the file on first start, with the admin account', async () => {
    expect(fs.existsSync(dbPath)).toBe(true);
    expect(await readFromDisk('SELECT username FROM users')).toEqual([['admin']]);
  });

  it('serves reads from memory straight away, and persists on flush', async () => {
    const before = fs.statSync(dbPath).mtimeMs;
    for (let i = 0; i < 20; i += 1) {
      db.prepare('INSERT INTO audit_log (actor, action) VALUES (?, ?)').run('test', `write-${i}`);
    }

    // Visible to the app immediately.
    expect(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE actor = 'test'").get().n).toBe(20);
    // Not yet rewritten: twenty writes did not cost twenty full-file saves.
    expect(fs.statSync(dbPath).mtimeMs).toBe(before);
    expect(await readFromDisk("SELECT COUNT(*) FROM audit_log WHERE actor = 'test'")).toEqual([[0]]);

    expect(flushDb()).toBe(true);
    expect(await readFromDisk("SELECT COUNT(*) FROM audit_log WHERE actor = 'test'")).toEqual([[20]]);
    expect(flushDb()).toBe(false);
  });

  it('never saves an in-memory demo database', async () => {
    flushDb();
    const before = fs.readFileSync(dbPath);
    const demo = await createMemoryDb();
    demo.exec('CREATE TABLE demo_only (id TEXT)');
    demo.prepare('INSERT INTO demo_only (id) VALUES (?)').run('visitor');
    demo.save();
    expect(flushDb()).toBe(false);
    expect(fs.readFileSync(dbPath).equals(before)).toBe(true);
  });
});
