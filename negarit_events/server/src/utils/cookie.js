/**
 * cookie.js — Secure HTTP-Only Cookie Helpers
 *
 * All auth cookies are:
 *  - httpOnly    → inaccessible to JavaScript (mitigates XSS theft)
 *  - secure      → HTTPS-only in production
 *  - sameSite    → 'strict' in production, 'lax' in development
 *                  ('strict' breaks OAuth redirects from third-party domains,
 *                   so 'lax' is used in development for DX)
 *  - signed      → tamper-evident via cookie-parser's COOKIE_SECRET
 *  - path        → scoped so the refresh token cookie is only sent to
 *                  the /auth/refresh and /auth/logout endpoints
 *
 * Two cookies are managed:
 *
 *  accessToken   — short-lived (15 min). Sent with every API request.
 *                  Path: '/' so all API endpoints receive it.
 *
 *  refreshToken  — long-lived (7 days). Sent ONLY to the refresh/logout
 *                  endpoints so it never rides along on regular API calls.
 *                  Path: '/api/v1/auth'
 */

import { NODE_ENV } from '../config/env.js';
import { refreshTokenExpiryDate } from './token.js';

const IS_PROD = NODE_ENV === 'production';

// Shared base options for all auth cookies
const BASE_OPTIONS = {
  httpOnly: true,
  secure:   IS_PROD,
  sameSite: IS_PROD ? 'strict' : 'lax',
  signed:   true,
};

// ── Set cookies ───────────────────────────────────────────────────────────────

/**
 * Attaches the access token as an httpOnly cookie on the response.
 *
 * @param {import('express').Response} res
 * @param {string} accessToken
 */
export const setAccessTokenCookie = (res, accessToken) => {
  res.cookie('accessToken', accessToken, {
    ...BASE_OPTIONS,
    path:    '/',
    maxAge:  15 * 60 * 1000, // 15 minutes in ms — mirrors JWT_ACCESS_EXPIRES_IN
  });
};

/**
 * Attaches the refresh token as an httpOnly cookie scoped to /api/v1/auth.
 * This is the most security-sensitive cookie — path scoping ensures the
 * browser only sends it when explicitly hitting the auth endpoints.
 *
 * @param {import('express').Response} res
 * @param {string} refreshToken
 */
export const setRefreshTokenCookie = (res, refreshToken) => {
  res.cookie('refreshToken', refreshToken, {
    ...BASE_OPTIONS,
    path:    '/api/v1/auth',
    expires: refreshTokenExpiryDate(),
  });
};

// ── Clear cookies ─────────────────────────────────────────────────────────────

/**
 * Clears both auth cookies by overwriting them with an expired value.
 * Called on logout and when a refresh token reuse attack is detected.
 *
 * @param {import('express').Response} res
 */
export const clearAuthCookies = (res) => {
  res.clearCookie('accessToken', {
    ...BASE_OPTIONS,
    path: '/',
  });
  res.clearCookie('refreshToken', {
    ...BASE_OPTIONS,
    path: '/api/v1/auth',
  });
};
