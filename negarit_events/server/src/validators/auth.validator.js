/**
 * auth.validator.js — Zod Schemas for Auth Routes
 *
 * Every schema is used with the validate() middleware in auth.routes.js.
 * validate() calls schema.safeParse(req.body) and returns a 422 with
 * field-level errors if anything fails — so controllers only run when
 * the input is already clean and type-coerced.
 *
 * Rules applied here intentionally:
 *  - Password min 8 chars, must contain at least one uppercase, one
 *    lowercase, one digit, and one special character.
 *    Rationale: NIST SP 800-63B recommends length over complexity, but
 *    a minimum complexity rule catches the most obvious weak passwords
 *    without being overly restrictive.
 *  - Email is always lowercased and trimmed so duplicates are impossible.
 *  - Name is stripped of leading/trailing whitespace and collapsed
 *    internal spaces to prevent spoofing with invisible characters.
 *  - confirmPassword is validated with .refine() and stripped from the
 *    parsed output so it never reaches the controller.
 */

import { z } from 'zod';

// ── Reusable field definitions ────────────────────────────────────────────────

const nameField = z
  .string({ required_error: 'Name is required' })
  .trim()
  .min(2,  'Name must be at least 2 characters')
  .max(80, 'Name cannot exceed 80 characters')
  .transform((val) => val.replace(/\s+/g, ' ')); // collapse multiple spaces

const emailField = z
  .string({ required_error: 'Email is required' })
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address');

const passwordField = z
  .string({ required_error: 'Password is required' })
  .min(8,   'Password must be at least 8 characters')
  .max(128, 'Password cannot exceed 128 characters')
  .refine(
    (val) => /[A-Z]/.test(val),
    'Password must contain at least one uppercase letter'
  )
  .refine(
    (val) => /[a-z]/.test(val),
    'Password must contain at least one lowercase letter'
  )
  .refine(
    (val) => /[0-9]/.test(val),
    'Password must contain at least one number'
  )
  .refine(
    (val) => /[^A-Za-z0-9]/.test(val),
    'Password must contain at least one special character'
  );

// ── Register ─────────────────────────────────────────────────────────────────

export const registerSchema = z
  .object({
    name:            nameField,
    email:           emailField,
    password:        passwordField,
    confirmPassword: z.string({ required_error: 'Please confirm your password' }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path:    ['confirmPassword'],
  })
  // Strip confirmPassword — the controller should never see it
  .transform(({ confirmPassword: _omit, ...rest }) => rest);

// ── Login ─────────────────────────────────────────────────────────────────────

export const loginSchema = z.object({
  email:    emailField,
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
});

// ── Forgot password ───────────────────────────────────────────────────────────

export const forgotPasswordSchema = z.object({
  email: emailField,
});

// ── Reset password ────────────────────────────────────────────────────────────

export const resetPasswordSchema = z
  .object({
    password:        passwordField,
    confirmPassword: z.string({ required_error: 'Please confirm your password' }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path:    ['confirmPassword'],
  })
  .transform(({ confirmPassword: _omit, ...rest }) => rest);

// ── Change password (authenticated) ──────────────────────────────────────────

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'Current password is required' })
      .min(1, 'Current password is required'),
    newPassword:     passwordField,
    confirmPassword: z.string({ required_error: 'Please confirm your new password' }),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path:    ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from the current password',
    path:    ['newPassword'],
  })
  .transform(({ confirmPassword: _omit, ...rest }) => rest);
