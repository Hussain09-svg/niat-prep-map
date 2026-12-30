import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { config } from '../config.js';
import { SCHEMA_SQL } from './schema.js';
import { POSTGRES_SCHEMA_SQL } from './schema.postgres.js';

dns.setDefaultResultOrder('ipv4first');
const { Pool } = pg;

let adapterInstance = null;

/**
 * Converts `?` placeholders to Postgres `$1, $2, ...` while ignoring `?` inside single-quoted string literals.
 */
function toPostgresParams(sql) {
  let out = '';
  let paramIdx = 1;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${paramIdx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Normalizes SQLite `datetime('now')` calls to Postgres `NOW()` when running on Supabase Postgres.
 */
function normalizeSqlForPostgres(sql) {
  let normalized = sql.replace(/datetime\('now'\)/gi, 'NOW()');
  // Case-insensitive search helper: SQLite LIKE is case-insensitive for ASCII, Postgres ILIKE is case-insensitive
  normalized = normalized.replace(/\bLIKE\b/gi, 'ILIKE');
  return toPostgresParams(normalized);
}

function createSqliteAdapter(sqliteDb) {
  const wrapRunner = (conn) => ({
    dialect: 'sqlite',
    async query(sql, params = []) {
      return conn.prepare(sql).all(...params);
    },
    async get(sql, params = []) {
      return conn.prepare(sql).get(...params) || null;
    },
    async run(sql, params = []) {
      const res = conn.prepare(sql).run(...params);
      return {
        lastInsertRowid: res.lastInsertRowid ? Number(res.lastInsertRowid) : null,
        changes: res.changes ?? 0,
      };
    },
    async exec(sql) {
      conn.exec(sql);
    },
  });

  const base = wrapRunner(sqliteDb);
  return {
    ...base,
    async transaction(fn) {
      sqliteDb.exec('BEGIN');
      try {
        const result = await fn(base);
        sqliteDb.exec('COMMIT');
        return result;
      } catch (err) {
        sqliteDb.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

function createPostgresAdapter(pool) {
  const wrapRunner = (client) => ({
    dialect: 'postgres',
    async query(sql, params = []) {
      const res = await client.query(normalizeSqlForPostgres(sql), params);
      return res.rows;
    },
    async get(sql, params = []) {
      const res = await client.query(normalizeSqlForPostgres(sql), params);
      return res.rows[0] || null;
    },
    async run(sql, params = []) {
      let pgSql = normalizeSqlForPostgres(sql).trim();
      const isInsert = /^\s*INSERT\s+INTO\s+/i.test(pgSql);
      if (isInsert && !/\bRETURNING\b/i.test(pgSql)) {
        pgSql = `${pgSql.replace(/;$/, '')} RETURNING *`;
      }
      const res = await client.query(pgSql, params);
      return {
        lastInsertRowid: res.rows?.[0]?.id ? Number(res.rows[0].id) : null,
        changes: res.rowCount ?? 0,
      };
    },
    async exec(sql) {
      await client.query(sql);
    },
  });

  const base = wrapRunner(pool);
  return {
    ...base,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx = wrapRunner(client);
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

/**
 * Initializes and returns the singleton database adapter:
 * - Uses Supabase PostgreSQL (`DATABASE_URL`) when configured
 * - Falls back to local SQLite (`node:sqlite`) when `DATABASE_URL` is blank
 */
export async function initDb() {
  if (adapterInstance) return adapterInstance;

  if (!fs.existsSync(config.uploadsDir)) {
    fs.mkdirSync(config.uploadsDir, { recursive: true });
  }

  if (config.databaseUrl) {
    const pool = new Pool({
      connectionString: config.databaseUrl,
      max: 10, // Free-tier friendly connection cap
      idleTimeoutMillis: 30000,
      ssl: config.databaseUrl.includes('sslmode=disable') || config.databaseUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
    });
    try {
      await pool.query(POSTGRES_SCHEMA_SQL);
      await pool.query(
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_status TEXT NOT NULL DEFAULT 'approved'"
      );
      adapterInstance = createPostgresAdapter(pool);
      console.log('Database connected: Supabase PostgreSQL');
      return adapterInstance;
    } catch (pgErr) {
      console.error(
        'PostgreSQL connection failed. If using Supabase on Render, use the IPv4 Pooler URI (aws-0-<region>.pooler.supabase.com:6543) instead of db.<ref>.supabase.co:',
        pgErr.message
      );
      throw pgErr;
    }
  }

  const dir = path.dirname(config.dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const { DatabaseSync } = await import('node:sqlite');
  const sqliteDb = new DatabaseSync(config.dbPath);
  sqliteDb.exec(SCHEMA_SQL);
  // Ensure supabase_uid column exists on pre-existing local SQLite DBs
  try {
    sqliteDb.exec('ALTER TABLE users ADD COLUMN supabase_uid TEXT');
  } catch {
    // Column already exists
  }
  try {
    sqliteDb.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_supabase_uid ON users(supabase_uid)');
  } catch {
    // Ignore if index already exists
  }
  try {
    sqliteDb.exec("ALTER TABLE users ADD COLUMN admin_status TEXT NOT NULL DEFAULT 'approved'");
  } catch {
    // Column already exists
  }
  adapterInstance = createSqliteAdapter(sqliteDb);
  console.log('Database connected: Local SQLite');
  return adapterInstance;
}

export function getDb() {
  if (!adapterInstance) {
    throw new Error('Database not initialized. Call await initDb() on startup.');
  }
  return adapterInstance;
}

export function parseJsonSafe(raw, fallback = []) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
