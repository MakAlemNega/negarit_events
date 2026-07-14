/**
 * env.js — Environment Variable Loader & Validator
 *
 * Loads .env via dotenv, then validates every required variable
 * using Zod. The process exits immediately with a clear error
 * message if anything is missing or malformed — catching config
 * mistakes at startup rather than at runtime.
 *
 * All other modules import from this file instead of reading
 * process.env directly, so the whole app works from one
 * typed, validated config object.
 */

import 'dotenv/config';
import { z } from 'zod';

// ── Schema ────────────────────────────────────────────────────────────────────

const envSchema = z.object({

  // ── Server ──────────────────────────────────────────────────────────────────
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  PORT: z
    .string()
    .regex(/^\d+$/, 'PORT must be a numeric string')
    .transform(Number)
    .default('5000'),

  API_VERSION: z.string().default('v1'),

  // ── CORS ────────────────────────────────────────────────────────────────────
  // Comma-separated list → parsed into an array in the transform below
  CLIENT_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((val) => val.split(',').map((o) => o.trim())),

  // ── MongoDB ─────────────────────────────────────────────────────────────────
  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required')
    .startsWith('mongodb', 'MONGODB_URI must start with mongodb or mongodb+srv'),

  // ── JWT ─────────────────────────────────────────────────────────────────────
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),

  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),

  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),

  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  // ── Cookie ──────────────────────────────────────────────────────────────────
  COOKIE_SECRET: z
    .string()
    .min(16, 'COOKIE_SECRET must be at least 16 characters'),

  // ── Cloudinary ──────────────────────────────────────────────────────────────
  CLOUDINARY_CLOUD_NAME: z.string().min(1, 'CLOUDINARY_CLOUD_NAME is required'),
  CLOUDINARY_API_KEY:    z.string().min(1, 'CLOUDINARY_API_KEY is required'),
  CLOUDINARY_API_SECRET: z.string().min(1, 'CLOUDINARY_API_SECRET is required'),

  // ── Stripe ──────────────────────────────────────────────────────────────────
  STRIPE_SECRET_KEY:          z.string().min(1, 'STRIPE_SECRET_KEY is required'),
  STRIPE_WEBHOOK_SECRET:      z.string().min(1, 'STRIPE_WEBHOOK_SECRET is required'),
  STRIPE_PLATFORM_FEE_PERCENT: z
    .string()
    .regex(/^\d+(\.\d+)?$/, 'STRIPE_PLATFORM_FEE_PERCENT must be a number')
    .transform(Number)
    .default('5'),

  // ── Email ───────────────────────────────────────────────────────────────────
  EMAIL_HOST:         z.string().min(1, 'EMAIL_HOST is required'),
  EMAIL_PORT:         z
    .string()
    .regex(/^\d+$/, 'EMAIL_PORT must be numeric')
    .transform(Number)
    .default('587'),
  EMAIL_SECURE:       z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  EMAIL_USER:         z.string().min(1, 'EMAIL_USER is required'),
  EMAIL_PASS:         z.string().min(1, 'EMAIL_PASS is required'),
  EMAIL_FROM_NAME:    z.string().default('Negarit Events'),
  EMAIL_FROM_ADDRESS: z.string().email('EMAIL_FROM_ADDRESS must be a valid email'),

  // ── Rate limiting ────────────────────────────────────────────────────────────
  RATE_LIMIT_WINDOW_MS:       z.string().transform(Number).default('900000'),
  RATE_LIMIT_MAX_REQUESTS:    z.string().transform(Number).default('100'),
  AUTH_RATE_LIMIT_WINDOW_MS:  z.string().transform(Number).default('900000'),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default('10'),
});

// ── Parse & validate ─────────────────────────────────────────────────────────

const _parsed = envSchema.safeParse(process.env);

if (!_parsed.success) {
  console.error('\n❌  Invalid environment configuration:\n');
  _parsed.error.issues.forEach((issue) => {
    console.error(`  • ${issue.path.join('.')}: ${issue.message}`);
  });
  console.error('\nFix the above variables in your .env file and restart.\n');
  process.exit(1);
}

// ── Typed config export ───────────────────────────────────────────────────────

const env = _parsed.data;

export default env;

/*
 * Convenience re-exports for the most commonly accessed groups,
 * so callers can destructure what they need:
 *
 *   import env from '../config/env.js';
 *   const { PORT, NODE_ENV } = env;
 */
export const {
  NODE_ENV,
  PORT,
  API_VERSION,
  CLIENT_ORIGINS,
  MONGODB_URI,
  JWT_ACCESS_SECRET,
  JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_SECRET,
  JWT_REFRESH_EXPIRES_IN,
  COOKIE_SECRET,
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
  STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET,
  STRIPE_PLATFORM_FEE_PERCENT,
  EMAIL_HOST,
  EMAIL_PORT,
  EMAIL_SECURE,
  EMAIL_USER,
  EMAIL_PASS,
  EMAIL_FROM_NAME,
  EMAIL_FROM_ADDRESS,
  RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_MAX_REQUESTS,
  AUTH_RATE_LIMIT_WINDOW_MS,
  AUTH_RATE_LIMIT_MAX_REQUESTS,
} = env;
