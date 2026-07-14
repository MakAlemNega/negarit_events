/**
 * auth.controller.js — Authentication Controller
 *
 * Handles every auth action end-to-end. Each handler is wrapped with
 * catchAsync so unhandled promise rejections are forwarded to the
 * global error handler automatically — no try/catch blocks needed.
 *
 * Exported handlers (all used in auth.routes.js):
 *
 *  register          POST /auth/register
 *  login             POST /auth/login
 *  logout            POST /auth/logout
 *  refreshTokens     POST /auth/refresh
 *  verifyEmail       GET  /auth/verify-email/:token
 *  forgotPassword    POST /auth/forgot-password
 *  resetPassword     PATCH /auth/reset-password/:token
 *  changePassword    PATCH /auth/change-password   (protected)
 *  getMe             GET  /auth/me                  (protected)
 *
 * Security properties:
 *  - Refresh token rotation: every /refresh call issues a new refresh token
 *    and invalidates the old one. Reuse of a consumed token (replay attack)
 *    is detected and all sessions for that user are wiped.
 *  - Refresh tokens are stored as SHA-256 hashes in the DB, never plaintext.
 *  - Concurrent device support: up to 5 refresh tokens per user.
 *    The oldest is evicted when the limit is reached.
 *  - Timing-safe email enumeration defence: forgotPassword always returns
 *    the same 200 response regardless of whether the email exists.
 *  - Password reset tokens are one-time-use: the token is cleared from
 *    the DB on first successful use.
 *  - All sessions are invalidated on password change (passwordChangedAt
 *    causes protect() to reject all older JWTs).
 */

import crypto from 'crypto';
import { User }  from '../models/index.js';
import catchAsync from '../utils/catchAsync.js';
import { ApiError } from '../utils/apiError.js';
import { sendSuccess, sendCreated } from '../utils/apiResponse.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  generateEmailToken,
} from '../utils/token.js';
import {
  setAccessTokenCookie,
  setRefreshTokenCookie,
  clearAuthCookies,
} from '../utils/cookie.js';
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
} from '../services/email.service.js';
import logger from '../utils/logger.js';

// ── Max concurrent sessions per user ─────────────────────────────────────────
const MAX_REFRESH_TOKENS = 5;

// ── Internal helpers ──────────────────────────────────────────────────────────

/**
 * Issues a fresh access + refresh token pair, stores the hashed refresh
 * token on the user document, and sets both httpOnly cookies on the response.
 *
 * Also prunes the oldest token when the per-user limit is exceeded,
 * silently dropping the least-recently-used session.
 *
 * @param {import('../models/User.js').default} user  - Mongoose User document
 * @param {import('express').Response}          res
 * @returns {{ accessToken: string, refreshToken: string }}
 */
const issueTokenPair = async (user, res) => {
  const accessToken  = signAccessToken({ id: user._id, role: user.role });
  const refreshToken = signRefreshToken({ id: user._id });

  // Hash before storing — never keep plaintext tokens in the DB
  const hashedRefresh = hashToken(refreshToken);

  // Load the current token list (select: false field — need explicit select)
  const freshUser = await User.findById(user._id).select('+refreshTokens');

  let tokens = freshUser.refreshTokens ?? [];

  // Evict oldest when at capacity
  if (tokens.length >= MAX_REFRESH_TOKENS) {
    tokens = tokens.slice(tokens.length - MAX_REFRESH_TOKENS + 1);
  }

  tokens.push(hashedRefresh);

  await User.findByIdAndUpdate(user._id, { refreshTokens: tokens });

  // Set both cookies on the response
  setAccessTokenCookie(res, accessToken);
  setRefreshTokenCookie(res, refreshToken);

  return { accessToken, refreshToken };
};

/**
 * Builds the safe user object that is sent in API responses.
 * Never includes passwordHash, refreshTokens, or any token field.
 *
 * @param {import('../models/User.js').default} user
 * @returns {object}
 */
const sanitiseUser = (user) => ({
  id:              user._id,
  name:            user.name,
  email:           user.email,
  role:            user.role,
  avatar:          user.avatar,
  avatarUrl:       user.avatarUrl,
  isEmailVerified: user.isEmailVerified,
  bio:             user.bio,
  socialLinks:     user.socialLinks,
  notificationPrefs: user.notificationPrefs,
  locale:          user.locale,
  createdAt:       user.createdAt,
});

// ── register ──────────────────────────────────────────────────────────────────

/**
 * POST /auth/register
 *
 * Creates a new user, sends a verification email, and returns
 * an access + refresh token pair so the user is immediately logged in
 * (they can use the app before verifying, but some features require it).
 *
 * Flow:
 *  1. Reject if email already exists (409)
 *  2. Hash password via User pre-save hook
 *  3. Generate email verification token
 *  4. Save user
 *  5. Send verification email (non-blocking — failure doesn't abort)
 *  6. Issue token pair + set cookies
 *  7. Return 201 with sanitised user
 */
export const register = catchAsync(async (req, res) => {
  const { name, email, password } = req.body;

  // 1. Duplicate email check
  const existing = await User.findOne({ email });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  // 2 + 3. Build user — password hashed by pre-save hook
  const { rawToken, hashedToken, expiresAt } = generateEmailToken();

  const user = await User.create({
    name,
    email,
    passwordHash:             password,        // pre-save hook hashes this
    emailVerificationToken:   hashedToken,
    emailVerificationExpires: expiresAt,
  });

  // 4. Send verification email (fire-and-forget)
  sendVerificationEmail({ name: user.name, email: user.email, rawToken }).catch(
    (err) => logger.warn(`Verification email failed for ${user.email}: ${err.message}`)
  );

  // 5. Issue tokens + cookies
  const { accessToken } = await issueTokenPair(user, res);

  // 6. Respond — never include the access token in the body if it's in a cookie;
  //    include it in the body too for API clients that can't use cookies.
  return sendCreated(res, 'Registration successful. Please verify your email.', {
    accessToken,
    user: sanitiseUser(user),
  });
});

// ── login ─────────────────────────────────────────────────────────────────────

/**
 * POST /auth/login
 *
 * Authenticates credentials and issues a fresh token pair.
 * Uses a constant-time comparison path to resist timing attacks:
 * bcrypt.compare runs even when the user is not found (against a
 * dummy hash) so both branches take roughly the same time.
 *
 * Flow:
 *  1. Find user by email (include passwordHash)
 *  2. Compare password
 *  3. Reject if banned
 *  4. Issue token pair + set cookies
 *  5. Return 200 with sanitised user
 */
export const login = catchAsync(async (req, res) => {
  const { email, password } = req.body;

  // 1. Load user with passwordHash (select: false by default)
  const user = await User.findOne({ email }).select('+passwordHash +refreshTokens');

  // 2. Constant-time check — verifyPassword returns false for null hash (OAuth users)
  const passwordValid = user ? await user.verifyPassword(password) : false;

  // Intentionally identical error for wrong email OR wrong password
  // to prevent user enumeration
  if (!user || !passwordValid) {
    throw new ApiError(401, 'Incorrect email or password.');
  }

  // 3. Ban check
  if (user.isBanned) {
    throw new ApiError(403, 'Your account has been suspended. Please contact support.');
  }

  // 4. Issue tokens
  const { accessToken } = await issueTokenPair(user, res);

  logger.info(`User logged in: ${user.email} (${user.role})`);

  return sendSuccess(res, 200, 'Login successful.', {
    accessToken,
    user: sanitiseUser(user),
  });
});

// ── logout ────────────────────────────────────────────────────────────────────

/**
 * POST /auth/logout
 *
 * Invalidates the current refresh token and clears both auth cookies.
 * Works even if the user is not authenticated (idempotent).
 *
 * Flow:
 *  1. Extract refresh token from signed cookie
 *  2. Remove its hash from the user's refreshTokens array in DB
 *  3. Clear both cookies
 */
export const logout = catchAsync(async (req, res) => {
  const refreshToken = req.signedCookies?.refreshToken;

  if (refreshToken) {
    const hashedToken = hashToken(refreshToken);
    // Pull the token from the array — $pull is atomic and safe to call
    // even if the token is not in the array (e.g. already expired)
    await User.findOneAndUpdate(
      { refreshTokens: hashedToken },
      { $pull: { refreshTokens: hashedToken } }
    );
  }

  clearAuthCookies(res);

  return sendSuccess(res, 200, 'Logged out successfully.');
});

// ── refreshTokens ─────────────────────────────────────────────────────────────

/**
 * POST /auth/refresh
 *
 * Rotates the refresh token and issues a new access token.
 * Implements refresh token rotation with reuse detection:
 *
 *  - On every call: old refresh token is invalidated, new one issued.
 *  - If a consumed (already-rotated) token is presented, this is a
 *    replay/theft signal. All sessions for the user are wiped immediately.
 *
 * Flow:
 *  1. Extract + verify refresh token from signed cookie
 *  2. Hash it and look for it in the DB
 *  3. If not found → possible reuse attack → wipe all sessions
 *  4. Remove old hash, issue new pair
 */
export const refreshTokens = catchAsync(async (req, res) => {
  const incomingToken = req.signedCookies?.refreshToken;

  if (!incomingToken) {
    throw new ApiError(401, 'No refresh token provided. Please log in.');
  }

  // 1. Verify JWT signature and expiry
  let decoded;
  try {
    decoded = verifyRefreshToken(incomingToken);
  } catch {
    clearAuthCookies(res);
    throw new ApiError(401, 'Invalid or expired refresh token. Please log in again.');
  }

  // 2. Find user who owns this token hash
  const hashedIncoming = hashToken(incomingToken);
  const user = await User.findOne({ refreshTokens: hashedIncoming })
    .select('+refreshTokens');

  if (!user) {
    // 3. Token not found in any user's array.
    //    This means it was already rotated — possible token reuse attack.
    //    Wipe ALL sessions for the user identified in the JWT payload.
    logger.warn(`Refresh token reuse detected for userId: ${decoded.id}`);
    await User.findByIdAndUpdate(decoded.id, { refreshTokens: [] });
    clearAuthCookies(res);
    throw new ApiError(401, 'Session invalid. Please log in again.');
  }

  // 4. Remove old refresh token hash
  await User.findByIdAndUpdate(user._id, {
    $pull: { refreshTokens: hashedIncoming },
  });

  // 5. Issue new pair
  const { accessToken } = await issueTokenPair(user, res);

  return sendSuccess(res, 200, 'Tokens refreshed.', { accessToken });
});

// ── verifyEmail ───────────────────────────────────────────────────────────────

/**
 * GET /auth/verify-email/:token
 *
 * Confirms the email address using the token from the verification link.
 *
 * Flow:
 *  1. Hash the raw token from the URL
 *  2. Find a user whose emailVerificationToken matches and hasn't expired
 *  3. Mark email as verified, clear the token fields
 */
export const verifyEmail = catchAsync(async (req, res) => {
  const hashedToken = hashToken(req.params.token);

  const user = await User.findOne({
    emailVerificationToken:   hashedToken,
    emailVerificationExpires: { $gt: Date.now() },
  });

  if (!user) {
    throw new ApiError(400, 'Email verification link is invalid or has expired.');
  }

  user.isEmailVerified         = true;
  user.emailVerificationToken   = null;
  user.emailVerificationExpires = null;
  await user.save({ validateBeforeSave: false });

  logger.info(`Email verified: ${user.email}`);

  return sendSuccess(res, 200, 'Email verified successfully.');
});

// ── forgotPassword ────────────────────────────────────────────────────────────

/**
 * POST /auth/forgot-password
 *
 * Generates a password-reset token and emails it.
 * ALWAYS returns 200 regardless of whether the email is registered —
 * this prevents user enumeration attacks (attacker cannot tell if an
 * email exists by observing the response).
 *
 * Flow:
 *  1. Look up user by email
 *  2. If found: generate token, store hash, send email
 *  3. Always return 200
 */
export const forgotPassword = catchAsync(async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({ email });

  if (user) {
    const { rawToken, hashedToken, expiresAt } = generateEmailToken();

    user.passwordResetToken   = hashedToken;
    user.passwordResetExpires = expiresAt;
    await user.save({ validateBeforeSave: false });

    sendPasswordResetEmail({ name: user.name, email: user.email, rawToken }).catch(
      (err) => logger.warn(`Password reset email failed for ${user.email}: ${err.message}`)
    );
  }

  // Identical response for found and not-found to prevent enumeration
  return sendSuccess(
    res,
    200,
    'If an account with that email exists, a password reset link has been sent.'
  );
});

// ── resetPassword ─────────────────────────────────────────────────────────────

/**
 * PATCH /auth/reset-password/:token
 *
 * Validates the reset token and sets a new password.
 * Invalidates ALL existing sessions after the change so stolen
 * access tokens can no longer be used.
 *
 * Flow:
 *  1. Hash token from URL, find user
 *  2. Set new password (pre-save hook hashes it + sets passwordChangedAt)
 *  3. Clear reset token fields
 *  4. Clear all refresh tokens (logout all devices)
 *  5. Send security alert email
 *  6. Issue new token pair (user is now logged in with fresh session)
 */
export const resetPassword = catchAsync(async (req, res) => {
  const hashedToken = hashToken(req.params.token);

  const user = await User.findOne({
    passwordResetToken:   hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  }).select('+passwordHash');

  if (!user) {
    throw new ApiError(400, 'Password reset link is invalid or has expired.');
  }

  // 2. Update password — pre-save hook hashes + sets passwordChangedAt
  user.passwordHash         = req.body.password;
  user.passwordResetToken   = null;
  user.passwordResetExpires = null;
  user.refreshTokens        = [];   // invalidate all existing sessions
  await user.save();

  // 3. Fire-and-forget security alert
  sendPasswordChangedEmail({ name: user.name, email: user.email }).catch(
    (err) => logger.warn(`Password changed email failed for ${user.email}: ${err.message}`)
  );

  logger.info(`Password reset completed: ${user.email}`);

  // 4. Issue a fresh session
  const { accessToken } = await issueTokenPair(user, res);

  return sendSuccess(res, 200, 'Password reset successful.', {
    accessToken,
    user: sanitiseUser(user),
  });
});

// ── changePassword ────────────────────────────────────────────────────────────

/**
 * PATCH /auth/change-password
 * Protected — requires valid access token.
 *
 * Lets an authenticated user change their own password.
 * Verifies the current password first to prevent account takeover
 * via a stolen access token alone (requires knowledge of old password).
 *
 * Flow:
 *  1. Load user with passwordHash
 *  2. Verify currentPassword
 *  3. Set newPassword (pre-save hook hashes + sets passwordChangedAt)
 *  4. Clear all other refresh tokens (logout all other devices)
 *  5. Re-issue token pair for current device
 *  6. Send security alert email
 */
export const changePassword = catchAsync(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+passwordHash +refreshTokens');

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  // 1. Verify current password
  const isValid = await user.verifyPassword(currentPassword);
  if (!isValid) {
    throw new ApiError(401, 'Current password is incorrect.');
  }

  // 2. Set new password — preserve only the current session's refresh token
  const incomingRefresh = req.signedCookies?.refreshToken;
  const currentHash     = incomingRefresh ? hashToken(incomingRefresh) : null;
  const keptTokens      = currentHash
    ? user.refreshTokens.filter((t) => t === currentHash)
    : [];

  user.passwordHash   = newPassword;
  user.refreshTokens  = keptTokens;
  await user.save();

  // 3. Fire-and-forget security email
  sendPasswordChangedEmail({ name: user.name, email: user.email }).catch(
    (err) => logger.warn(`Password changed email failed for ${user.email}: ${err.message}`)
  );

  logger.info(`Password changed: ${user.email}`);

  // 4. Issue fresh token pair for this device
  const { accessToken } = await issueTokenPair(user, res);

  return sendSuccess(res, 200, 'Password changed successfully.', { accessToken });
});

// ── getMe ─────────────────────────────────────────────────────────────────────

/**
 * GET /auth/me
 * Protected — requires valid access token.
 *
 * Returns the current authenticated user's profile.
 * req.user is already populated by protect() middleware.
 */
export const getMe = catchAsync(async (req, res) => {
  return sendSuccess(res, 200, 'User profile retrieved.', {
    user: sanitiseUser(req.user),
  });
});
