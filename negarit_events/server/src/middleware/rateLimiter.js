/**
 * rateLimiter.js — Express Rate Limiting Middleware
 *
 * Two limiters are exported:
 *
 *  globalLimiter  — Applied to all routes in app.js.
 *                   Prevents general API abuse.
 *                   Default: 100 requests per 15 minutes per IP.
 *
 *  authLimiter    — Applied only to authentication routes (/auth/*).
 *                   Stricter limit to slow brute-force attacks.
 *                   Default: 10 requests per 15 minutes per IP.
 *
 * Limits are configurable via environment variables so they can be
 * adjusted per deployment without code changes.
 *
 * In production, configure a Redis store (e.g. rate-limit-redis) to
 * share state across multiple API instances. The current in-memory
 * store is suitable for single-instance deployments.
 */

import rateLimit from 'express-rate-limit';
import {
  RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_MAX_REQUESTS,
  AUTH_RATE_LIMIT_WINDOW_MS,
  AUTH_RATE_LIMIT_MAX_REQUESTS,
} from '../config/env.js';

// ── Shared handler ────────────────────────────────────────────────────────────

/**
 * Returns a consistent JSON response when the rate limit is exceeded.
 * Overrides the default HTML response from express-rate-limit.
 */
const rateLimitHandler = (req, res) => {
  res.status(429).json({
    success: false,
    status:  'fail',
    message: 'Too many requests from this IP, please try again later.',
    errors:  [],
  });
};

// ── Global limiter ────────────────────────────────────────────────────────────

export const globalLimiter = rateLimit({
  windowMs:         RATE_LIMIT_WINDOW_MS,
  max:              RATE_LIMIT_MAX_REQUESTS,
  standardHeaders:  true,   // adds RateLimit-* headers (RFC 6585)
  legacyHeaders:    false,  // disables X-RateLimit-* (deprecated)
  handler:          rateLimitHandler,
  // Skip rate limiting for internal health checks
  skip: (req) => req.path === '/api/health',
});

// ── Auth limiter (stricter) ───────────────────────────────────────────────────

export const authLimiter = rateLimit({
  windowMs:        AUTH_RATE_LIMIT_WINDOW_MS,
  max:             AUTH_RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders:   false,
  handler:         rateLimitHandler,
  // Only count failed requests (4xx) toward the limit
  // so legitimate users aren't penalised for successful logins
  skipSuccessfulRequests: true,
});
