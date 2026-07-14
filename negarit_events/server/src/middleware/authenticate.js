/**
 * authenticate.js — JWT Authentication Middleware
 *
 * Verifies the access token on incoming requests and attaches the
 * authenticated user to req.user.
 *
 * Token lookup order:
 *  1. Authorization header:  "Bearer <token>"
 *  2. Signed cookie:         "accessToken"  (for browser clients)
 *
 * Exports two middlewares:
 *
 *  protect       — requires a valid token; throws 401 if missing/invalid.
 *  optionalAuth  — attaches req.user if a valid token is present,
 *                  but does NOT block the request if there is none.
 *                  Useful for routes that show richer data to logged-in users
 *                  (e.g. "is this event bookmarked?").
 */

import jwt from 'jsonwebtoken';
import { User } from '../models/index.js';
import { ApiError } from '../utils/apiError.js';
import catchAsync from '../utils/catchAsync.js';
import { JWT_ACCESS_SECRET } from '../config/env.js';

// ── Token extractor ───────────────────────────────────────────────────────────

/**
 * Pulls the raw JWT string from the request.
 * Returns null if no token is found.
 *
 * @param {import('express').Request} req
 * @returns {string|null}
 */
const extractToken = (req) => {
  // 1. Authorization header
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.split(' ')[1];
  }

  // 2. Signed cookie (set by the /auth/login endpoint)
  if (req.cookies?.accessToken) {
    return req.cookies.accessToken;
  }

  return null;
};

// ── Core verification logic ───────────────────────────────────────────────────

/**
 * Verifies the token, loads the user from the DB, and checks that
 * the user is still active and has not changed their password after
 * the token was issued.
 *
 * @param {string} token
 * @returns {Promise<import('../models/User.js').default>}
 * @throws {ApiError}
 */
const verifyAndLoadUser = async (token) => {
  // 1. Verify signature and expiry — throws JsonWebTokenError / TokenExpiredError
  //    (both are caught and normalised by errorHandler.js)
  const decoded = jwt.verify(token, JWT_ACCESS_SECRET);

  // 2. Check the user still exists
  const user = await User.findById(decoded.id).select('+passwordChangedAt');
  if (!user) {
    throw new ApiError(401, 'The user belonging to this token no longer exists.');
  }

  // 3. Check the user is not banned
  if (user.isBanned) {
    throw new ApiError(403, 'Your account has been suspended. Please contact support.');
  }

  // 4. Check the password has not been changed after the token was issued
  if (user.passwordChangedAfter(decoded.iat)) {
    throw new ApiError(401, 'Password was recently changed. Please log in again.');
  }

  return user;
};

// ── protect ───────────────────────────────────────────────────────────────────

/**
 * Hard authentication guard.
 * Blocks unauthenticated requests with 401.
 */
export const protect = catchAsync(async (req, res, next) => {
  const token = extractToken(req);

  if (!token) {
    throw new ApiError(401, 'You are not logged in. Please log in to get access.');
  }

  req.user = await verifyAndLoadUser(token);
  next();
});

// ── optionalAuth ──────────────────────────────────────────────────────────────

/**
 * Soft authentication — attaches req.user if a valid token exists.
 * Never throws; always calls next().
 */
export const optionalAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (token) {
      req.user = await verifyAndLoadUser(token);
    }
  } catch {
    // Silently ignore invalid/expired tokens for optional routes
    req.user = null;
  }
  next();
};
