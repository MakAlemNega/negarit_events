/**
 * auth.routes.js — Authentication Route Definitions
 *
 * Every route in this file is prefixed with /api/v1/auth
 * (the prefix is applied in routes/index.js).
 *
 * Middleware chain per route:
 *
 *  Public routes
 *  ─────────────────────────────────────────────────────────────────
 *  POST   /register          authLimiter → validate(register) → register
 *  POST   /login             authLimiter → validate(login)    → login
 *  POST   /logout            (no auth required — idempotent)   → logout
 *  POST   /refresh           (reads signed cookie only)        → refreshTokens
 *  GET    /verify-email/:token                                 → verifyEmail
 *  POST   /forgot-password   authLimiter → validate(forgot)   → forgotPassword
 *  PATCH  /reset-password/:token validate(reset)              → resetPassword
 *
 *  Protected routes  (require valid access token)
 *  ─────────────────────────────────────────────────────────────────
 *  GET    /me                protect → getMe
 *  PATCH  /change-password   protect → validate(change) → changePassword
 *
 * Why authLimiter only on mutating public routes:
 *  - register / login / forgot-password are the brute-force targets.
 *  - logout / refresh / verify-email are self-limiting (require a valid
 *    token or a one-time link) so the global limiter is sufficient.
 */

import { Router } from 'express';
import { authLimiter }   from '../middleware/rateLimiter.js';
import { protect }       from '../middleware/authenticate.js';
import { validate }      from '../middleware/validate.js';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} from '../validators/auth.validator.js';
import {
  register,
  login,
  logout,
  refreshTokens,
  verifyEmail,
  forgotPassword,
  resetPassword,
  changePassword,
  getMe,
} from '../controllers/auth.controller.js';

const router = Router();

// ── Public ────────────────────────────────────────────────────────────────────

/**
 * @route   POST /api/v1/auth/register
 * @desc    Create a new user account
 * @access  Public
 * @body    { name, email, password, confirmPassword }
 */
router.post('/register',
  authLimiter,
  validate(registerSchema),
  register
);

/**
 * @route   POST /api/v1/auth/login
 * @desc    Authenticate with email + password; returns access token + sets cookies
 * @access  Public
 * @body    { email, password }
 */
router.post('/login',
  authLimiter,
  validate(loginSchema),
  login
);

/**
 * @route   POST /api/v1/auth/logout
 * @desc    Invalidate the current refresh token and clear auth cookies
 * @access  Public (idempotent — safe to call even when not logged in)
 */
router.post('/logout', logout);

/**
 * @route   POST /api/v1/auth/refresh
 * @desc    Rotate the refresh token and issue a new access token
 * @access  Public (authenticated via signed refresh-token cookie)
 */
router.post('/refresh', refreshTokens);

/**
 * @route   GET /api/v1/auth/verify-email/:token
 * @desc    Confirm a user's email address via the link sent on registration
 * @access  Public
 * @param   token  Raw verification token from email link
 */
router.get('/verify-email/:token', verifyEmail);

/**
 * @route   POST /api/v1/auth/forgot-password
 * @desc    Send a password-reset link to the provided email
 * @access  Public
 * @body    { email }
 */
router.post('/forgot-password',
  authLimiter,
  validate(forgotPasswordSchema),
  forgotPassword
);

/**
 * @route   PATCH /api/v1/auth/reset-password/:token
 * @desc    Set a new password using the token from the reset email
 * @access  Public
 * @param   token  Raw reset token from email link
 * @body    { password, confirmPassword }
 */
router.patch('/reset-password/:token',
  validate(resetPasswordSchema),
  resetPassword
);

// ── Protected ─────────────────────────────────────────────────────────────────

/**
 * @route   GET /api/v1/auth/me
 * @desc    Return the currently authenticated user's profile
 * @access  Private
 */
router.get('/me', protect, getMe);

/**
 * @route   PATCH /api/v1/auth/change-password
 * @desc    Change password for the currently authenticated user
 * @access  Private
 * @body    { currentPassword, newPassword, confirmPassword }
 */
router.patch('/change-password',
  protect,
  validate(changePasswordSchema),
  changePassword
);

export default router;
