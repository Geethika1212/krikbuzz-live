import dotenv from 'dotenv';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Explicitly resolve the project root .env regardless of current working directory
export const ENV_FILE_PATH = path.resolve(__dirname, '..', '..', '.env');
dotenv.config({ path: ENV_FILE_PATH });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Generate an ephemeral secret only for local dev/tests if JWT_SECRET is omitted.
// In production, refuse to run silently with a weak/missing secret.
const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
if (isProduction && (!rawJwtSecret || rawJwtSecret.length < 16 || rawJwtSecret.includes('replace-with'))) {
  throw new Error('JWT_SECRET must be set to a strong random string (16+ chars) in production.');
}
const jwtSecret = rawJwtSecret || crypto.randomBytes(32).toString('hex');
const jwtSecretWarning = !rawJwtSecret && !isProduction;

function parsePositiveInt(value, fallback, min = 1, max = 3_600_000) {
  const num = Number.parseInt(value, 10);
  if (!Number.isFinite(num) || num < min || num > max) return fallback;
  return num;
}

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

const rawCors = (process.env.CORS_ORIGIN || '').trim();
const corsOrigins = rawCors
  ? rawCors.split(',').map((s) => s.trim()).filter(Boolean)
  : [];

export const config = Object.freeze({
  nodeEnv,
  isProduction,
  port: parsePositiveInt(process.env.PORT, 3000, 1, 65535),
  corsOrigins,

  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  databaseSsl: process.env.DATABASE_SSL === undefined || process.env.DATABASE_SSL === ''
    ? null
    : parseBool(process.env.DATABASE_SSL, false),
  databaseSslRejectUnauthorized:
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === undefined ||
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === ''
      ? null
      : parseBool(process.env.DATABASE_SSL_REJECT_UNAUTHORIZED, true),

  jwtSecret,
  jwtSecretWarning,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  demoMatchId: (process.env.DEMO_MATCH_ID || 'demo').trim() || 'demo',
  simulatorEnabled: parseBool(process.env.SIMULATOR_ENABLED, true),
  simulatorIntervalMs: parsePositiveInt(process.env.SIMULATOR_INTERVAL_MS, 2000, 100, 30000),
  demoOversPerInnings: parsePositiveInt(process.env.DEMO_OVERS_PER_INNINGS, 5, 1, 20),

  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim(),
  aiBallCommentaryEnabled: parseBool(process.env.AI_BALL_COMMENTARY_ENABLED, true),
  aiCommentaryEveryNBalls: parsePositiveInt(process.env.AI_COMMENTARY_EVERY_N_BALLS, 3, 1, 20),
  aiRequestTimeoutMs: parsePositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 12000, 1000, 60000),

  seedDemoUser: parseBool(process.env.SEED_DEMO_USER, false),
  demoUserEmail: (process.env.DEMO_USER_EMAIL || 'fan@example.com').trim(),
  demoUserUsername: (process.env.DEMO_USER_USERNAME || 'demo_fan').trim(),
  demoUserPassword: process.env.DEMO_USER_PASSWORD || '',
});

/**
 * Returns safe runtime status (never includes secrets).
 */
export function isAiConfigured() {
  return Boolean(config.geminiApiKey && !config.geminiApiKey.startsWith('your-'));
}
