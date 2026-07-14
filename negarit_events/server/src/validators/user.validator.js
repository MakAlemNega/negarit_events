/**
 * user.validator.js — Zod Schemas for User Routes
 */
import { z } from 'zod';

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid MongoDB ObjectId');

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80)
    .optional(),
  bio:   z.string().trim().max(500, 'Bio cannot exceed 500 characters').optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{6,14}$/, 'Phone must be a valid E.164 number')
    .optional()
    .nullable(),
  locale: z
    .string()
    .trim()
    .regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'Locale must be a valid BCP 47 tag')
    .optional(),
  socialLinks: z
    .object({
      website:   z.string().trim().url().or(z.literal('')).optional(),
      twitter:   z.string().trim().max(100).optional(),
      instagram: z.string().trim().max(100).optional(),
      facebook:  z.string().trim().max(100).optional(),
      linkedin:  z.string().trim().url().or(z.literal('')).optional(),
      youtube:   z.string().trim().url().or(z.literal('')).optional(),
    })
    .optional(),
});

export const updateNotificationPrefsSchema = z.object({
  emailOnBooking:      z.boolean().optional(),
  emailOnReminder:     z.boolean().optional(),
  emailOnCancellation: z.boolean().optional(),
  emailOnPayout:       z.boolean().optional(),
  emailOnNewFollower:  z.boolean().optional(),
  emailOnMarketing:    z.boolean().optional(),
});

export const adminUpdateUserSchema = z.object({
  role:       z.enum(['user', 'organizer', 'admin']).optional(),
  isBanned:   z.boolean().optional(),
  banReason:  z.string().trim().max(500).optional(),
  isEmailVerified: z.boolean().optional(),
});

export const userListQuerySchema = z.object({
  page:     z.string().regex(/^\d+$/).transform(Number).optional().default('1'),
  limit:    z.string().regex(/^\d+$/).transform(Number).optional().default('20'),
  role:     z.enum(['user', 'organizer', 'admin']).optional(),
  isBanned: z.string().transform((v) => v === 'true').optional(),
  q:        z.string().trim().optional(),
  sort:     z.string().optional().default('-createdAt'),
});

export const objectIdParamSchema = z.object({
  id: objectId,
});
