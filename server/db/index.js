import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { SCHEMA_SQL } from './schema.js';

let dbInstance = null;

/**
 * Returns the singleton SQLite database connection, initializing schema if needed.
 */
export function getDb() {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(config.dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(config.uploadsDir)) {
    fs.mkdirSync(config.uploadsDir, { recursive: true });
  }

  dbInstance = new DatabaseSync(config.dbPath);
  dbInstance.exec(SCHEMA_SQL);
  return dbInstance;
}

export function parseJsonSafe(raw, fallback = []) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
