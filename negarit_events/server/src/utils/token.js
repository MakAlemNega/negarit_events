/**
 * token.js — JWT Sign / Verify Helpers
 *
 * Centralises all token operations so the algorithm, secrets, and
 * expiry values are never duplicated across files.
 *
 * Three token types:
 *
 *  Access token   — short-lived (15 min), sent in Authorization header or
 *                   httpOnly cookie. Carries id + role for fast auth checks
 *                   without a DB hit on every request.
 *
 *  Refresh token  — long-lived (7 days), stored as an httpOnly cookie AND
 *                   hashed in the user's refreshTokens[] array in MongoDB.
 *                   Used only on POST /auth/refresh to issue a new access token.
 *                   Rotation: old refresh token is invalidated and a new one issued.
 *
 *  Email token    — short-lived (1 h), signed with the access secret,
 *                   embedded in email links (verify-email, reset-password).
 *                   Contains a purpose field to prevent token reuse across flows.
 */

import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import {
  JWT_ACCESS_SECRET,
  JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_SECRET,
  JWT_REFRESH_EXPIRES_IN,
} from '../config/env.js';

// ── Access token ──────────────────────────────────────────────────────────────

/**
 * Signs a short-lived access token.
 *
 * @param {{ id: string, role: string }} payload
 * @returns {string}  Signed JWT string
 */
export const signAccessToken = ({ id, role }) =>
  jwt.sign({ id, role }, JWT_ACCESS_SECRET, {
    expiresIn: JWT_ACCESS_EXPIRES_IN,
    algorithm: 'HS256',
  });

/**
 * Verifies an access token and returns the decoded payload.
 * Throws JsonWebTokenError or TokenExpiredError on failure
 * (both are normalised by errorHandler.js).
 *
 * @param {string} token
 * @returns {{ id: string, role: string, iat: number, exp: number }}
 */
export const verifyAccessToken = (token) =>
  jwt.verify(token, JWT_ACCESS_SECRET, { algorithms: ['HS256'] });

// ── Refresh token ─────────────────────────────────────────────────────────────

/**
 * Signs a long-lived refresh token.
 *
 * @param {{ id: string }} payload
 * @returns {string}  Signed JWT string
 */
export const signRefreshToken = ({ id }) =>
  jwt.sign({ id }, JWT_REFRESH_SECRET, {
    expiresIn: JWT_REFRESH_EXPIRES_IN,
    algorithm: 'HS256',
  });

/**
 * Verifies a refresh token and returns the decoded payload.
 *
 * @param {string} token
 * @returns {{ id: string, iat: number, exp: number }}
 */
export const verifyRefreshToken = (token) =>
  jwt.verify(token, JWT_REFRESH_SECRET, { algorithms: ['HS256'] });

// ── Token hashing ─────────────────────────────────────────────────────────────

/**
 * Hashes a token with SHA-256 before storing it in MongoDB.
 * We never store refresh tokens in plaintext — if the DB is compromised
 * the attacker gets useless hashes, not live session tokens.
 *
 * @param {string} token  - Raw JWT or random token string
 * @returns {string}      - Hex-encoded SHA-256 hash
 */
export const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

// ── Email / one-time tokens ───────────────────────────────────────────────────

/**
 * Generates a cryptographically random hex string for use in
 * email-verification and password-reset links.
 * The raw value goes into the email link; the hash is stored in MongoDB.
 *
 * @returns {{ rawToken: string, hashedToken: string, expiresAt: Date }}
 */
export const generateEmailToken = () => {
  const rawToken    = crypto.randomBytes(32).toString('hex');
  const hashedToken = hashToken(rawToken);
  const expiresAt   = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now
  return { rawToken, hashedToken, expiresAt };
};

// ── Cookie expiry helpers ─────────────────────────────────────────────────────

/**
 * Returns the refresh token expiry as a Date object.
 * Parsed from the JWT_REFRESH_EXPIRES_IN string (e.g. "7d" → 7 days).
 * Used to set the cookie maxAge so it mirrors the token lifetime exactly.
 *
 * @returns {Date}
 */
export const refreshTokenExpiryDate = () => {
  const raw = JWT_REFRESH_EXPIRES_IN; // e.g. "7d", "24h", "60m"
  const unit = raw.slice(-1);
  const value = parseInt(raw.slice(0, -1), 10);

  const msMap = { d: 864e5, h: 36e5, m: 6e4, s: 1e3 };
  const ms = (msMap[unit] ?? 864e5) * value;
  return new Date(Date.now() + ms);
};
