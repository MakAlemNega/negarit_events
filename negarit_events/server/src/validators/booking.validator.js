/**
 * booking.validator.js — Zod Schemas for Booking Routes
 */
import { z } from 'zod';

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid MongoDB ObjectId');

const bookingItemSchema = z.object({
  ticketTierId: objectId,
  quantity: z
    .number()
    .int()
    .min(1, 'Quantity must be at least 1')
    .max(100, 'Cannot purchase more than 100 tickets in one order'),
});

export const createBookingSchema = z.object({
  eventId:   objectId,
  items:     z.array(bookingItemSchema).min(1, 'At least one ticket item is required'),
  promoCode: z.string().trim().toUpperCase().optional(),
  specialRequests: z.string().trim().max(500).optional().default(''),
  attendeeName:    z.string().trim().max(80).optional(),
  attendeeEmail:   z.string().trim().toLowerCase().email().optional(),
  attendeePhone:   z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{6,14}$/)
    .optional()
    .or(z.literal('')),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(5, 'Please provide a reason').max(500),
});

export const refundBookingSchema = z.object({
  reason: z
    .enum(['duplicate', 'fraudulent', 'requested_by_customer', 'event_cancelled', 'other'])
    .default('requested_by_customer'),
  note: z.string().trim().max(500).optional().default(''),
});

export const bookingListQuerySchema = z.object({
  page:    z.string().regex(/^\d+$/).transform(Number).optional().default('1'),
  limit:   z.string().regex(/^\d+$/).transform(Number).optional().default('20'),
  status:  z
    .enum(['pending', 'confirmed', 'cancelled', 'refunded', 'partially_refunded', 'completed'])
    .optional(),
  eventId: objectId.optional(),
  sort:    z.string().optional().default('-createdAt'),
});

export const objectIdParamSchema = z.object({
  id: objectId,
});

export const ticketCodeParamSchema = z.object({
  code: z.string().uuid('Ticket code must be a valid UUID'),
});
