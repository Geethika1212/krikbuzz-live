import pg from 'pg';
import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';

const { Pool } = pg;

let pool = null;

function parseDbUrlSafe(connectionString) {
  try {
    return new URL(connectionString);
  } catch {
    return null;
  }
}

function isPlaceholderDatabaseUrl(connectionString) {
  return (
    connectionString.includes('USER:PASSWORD@HOST') ||
    connectionString.includes('YOUR_PASSWORD') ||
    connectionString.includes('<password>') ||
    connectionString.includes('replace-with')
  );
}

/**
 * Determines SSL configuration safely for Neon, Render, and local PostgreSQL.
 * - Honors explicit sslmode=disable in URL or DATABASE_SSL=false for local DBs.
 * - Always enables SSL for Neon (*.neon.tech) and URLs with sslmode=require/verify-full/verify-ca/prefer.
 */
function buildSslOption(connectionString) {
  const parsed = parseDbUrlSafe(connectionString);
  const host = (parsed?.hostname || '').toLowerCase();
  const sslMode = (parsed?.searchParams.get('sslmode') || '').toLowerCase();

  const isLocal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');

  const isNeon = host.includes('neon.tech');

  if (sslMode === 'disable') {
    return false;
  }

  const urlRequestsSsl =
    ['require', 'verify-full', 'verify-ca', 'prefer'].includes(sslMode) ||
    parsed?.searchParams.get('ssl') === 'true';

  const shouldUseSsl =
    config.databaseSsl === true ||
    urlRequestsSsl ||
    isNeon ||
    (config.databaseSsl !== false && !isLocal);

  if (!shouldUseSsl) {
    return false;
  }

  // Respect explicit override if provided; otherwise verify certs for Neon/verify-full/verify-ca
  const rejectUnauthorized =
    config.databaseSslRejectUnauthorized !== null
      ? config.databaseSslRejectUnauthorized
      : isNeon || sslMode === 'verify-full' || sslMode === 'verify-ca';

  return { rejectUnauthorized };
}

/**
 * Removes sslmode query params from the URL ONLY when we explicitly configure the ssl object,
 * avoiding pg-connection-string v3 alias warnings and conflicts with rejectUnauthorized.
 */
function normalizeConnectionString(connectionString) {
  const parsed = parseDbUrlSafe(connectionString);
  if (!parsed) return connectionString;
  const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
  if (['require', 'verify-ca', 'prefer'].includes(sslMode)) {
    parsed.searchParams.delete('sslmode');
  }
  return parsed.toString();
}

/**
 * Creates or returns the shared PostgreSQL connection pool.
 */
export function getPool(overrideUrl) {
  if (pool) return pool;

  const rawUrl = (overrideUrl || config.databaseUrl || '').trim();
  if (!rawUrl || isPlaceholderDatabaseUrl(rawUrl)) {
    throw new Error(
      'DATABASE_URL is not configured. Set your real Neon PostgreSQL connection string as DATABASE_URL in the project root .env file (or Render environment variables).'
    );
  }

  const parsed = parseDbUrlSafe(rawUrl);
  const ssl = buildSslOption(rawUrl);
  const connectionString = ssl ? normalizeConnectionString(rawUrl) : rawUrl;
  const isNeon = (parsed?.hostname || '').toLowerCase().includes('neon.tech');

  pool = new Pool({
    connectionString,
    ssl,
    max: isNeon ? 10 : 15,
    idleTimeoutMillis: isNeon ? 20_000 : 30_000,
    connectionTimeoutMillis: isNeon ? 20_000 : 12_000,
    keepAlive: true,
  });

  logger.info('PostgreSQL pool initialized', {
    host: parsed?.hostname || 'unknown',
    database: parsed?.pathname?.replace(/^\//, '') || 'unknown',
    sslEnabled: Boolean(ssl),
    neonDetected: isNeon,
  });

  pool.on('error', (err) => {
    logger.error('Unexpected PostgreSQL idle client error', { message: err.message });
  });

  return pool;
}

/**
 * Executes a parameterized SQL query using the shared pool.
 */
export async function query(text, params = []) {
  return getPool().query(text, params);
}

/**
 * Runs a callback inside a PostgreSQL transaction (BEGIN / COMMIT / ROLLBACK).
 */
export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      logger.error('Rollback failed', { message: rollbackErr.message });
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Checks live database connectivity.
 */
export async function checkDbHealth() {
  try {
    const start = Date.now();
    await query('SELECT 1 AS ok');
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * Cleanly closes the PostgreSQL pool on server shutdown.
 */
export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
    logger.info('PostgreSQL connection pool closed');
  }
}
