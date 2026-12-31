#!/usr/bin/env node
// npm run backup — copies the database file into the backups folder and prunes
// old copies. Safe while the server is running: the server writes the file
// atomically, so the copy is always a complete database (at most one save
// window behind the server's memory).
//
// Uses the same settings as the server: CLOUDSENTINEL_DB_PATH,
// CLOUDSENTINEL_BACKUP_DIR and CLOUDSENTINEL_BACKUP_KEEP (from .env too).
import 'dotenv/config';
import fs from 'fs';
import { DB_PATH } from '../server/db.js';
import { backupConfig, writeBackup } from '../server/lib/backup.js';

if (!fs.existsSync(DB_PATH)) {
  console.error(`No database at ${DB_PATH}; nothing to back up.`);
  process.exit(1);
}

const config = backupConfig();
const file = writeBackup(fs.readFileSync(DB_PATH), config);
console.log(`Backed up ${DB_PATH}\n       to ${file}\n(keeping the newest ${config.keep} in ${config.dir})`);
