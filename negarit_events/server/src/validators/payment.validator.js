/**
 * payment.validator.js — Zod Schemas for Payment Routes
 */
import { z } from 'zod';

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid MongoDB ObjectId');

export const createPaymentIntentSchema = z.object({
  bookingId: objectId,
});

export const confirmPaymentSchema = z.object({
  paymentIntentId: z
    .string()
    .trim()
    .startsWith('pi_', 'Must be a valid Stripe PaymentIntent ID'),
});

export const refundPaymentSchema = z.object({
  amount: z
    .number()
    .int()
    .min(1, 'Refund amount must be at least 1 cent')
    .optional(),
  reason: z
    .enum(['duplicate', 'fraudulent', 'requested_by_customer', 'event_cancelled', 'other'])
    .default('requested_by_customer'),
  note: z.string().trim().max(500).optional().default(''),
});

export const paymentListQuerySchema = z.object({
  page:   z.string().regex(/^\d+$/).transform(Number).optional().default('1'),
  limit:  z.string().regex(/^\d+$/).transform(Number).optional().default('20'),
  status: z
    .enum(['pending', 'processing', 'succeeded', 'failed', 'cancelled', 'refunded', 'partially_refunded'])
    .optional(),
  sort:   z.string().optional().default('-createdAt'),
});

export const objectIdParamSchema = z.object({
  id: objectId,
});
