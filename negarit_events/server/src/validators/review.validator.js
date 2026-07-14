/**
 * review.validator.js — Zod Schemas for Review Routes
 */
import { z } from 'zod';

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid MongoDB ObjectId');

export const createReviewSchema = z.object({
  bookingId: objectId,
  rating:    z.number().int().min(1, 'Rating must be at least 1').max(5, 'Rating cannot exceed 5'),
  title:     z.string().trim().max(120).optional().default(''),
  body:      z
    .string()
    .trim()
    .min(10, 'Review must be at least 10 characters')
    .max(3000, 'Review cannot exceed 3,000 characters'),
});

export const updateReviewSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  title:  z.string().trim().max(120).optional(),
  body:   z.string().trim().min(10).max(3000).optional(),
});

export const organizerReplySchema = z.object({
  text: z
    .string()
    .trim()
    .min(10, 'Reply must be at least 10 characters')
    .max(2000, 'Reply cannot exceed 2,000 characters'),
});

export const moderateReviewSchema = z.object({
  isHidden:     z.boolean(),
  hiddenReason: z.string().trim().max(500).optional().default(''),
});

export const reviewListQuerySchema = z.object({
  page:   z.string().regex(/^\d+$/).transform(Number).optional().default('1'),
  limit:  z.string().regex(/^\d+$/).transform(Number).optional().default('20'),
  sort:   z.string().optional().default('-createdAt'),
  rating: z.string().regex(/^[1-5]$/).transform(Number).optional(),
});

export const objectIdParamSchema = z.object({
  id: objectId,
});

export const eventReviewParamSchema = z.object({
  eventId: objectId,
});
