/**
 * event.validator.js — Zod Schemas for Event Routes
 */
import { z } from 'zod';

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid MongoDB ObjectId');

const imageSchema = z.object({
  url:      z.string().url('Must be a valid URL').optional().default(''),
  publicId: z.string().optional().default(''),
  altText:  z.string().max(200).optional().default(''),
  caption:  z.string().max(200).optional().default(''),
});

const coordinatesSchema = z.object({
  type:        z.literal('Point').default('Point'),
  coordinates: z
    .tuple([
      z.number().min(-180).max(180, 'Longitude must be between -180 and 180'),
      z.number().min(-90).max(90,   'Latitude must be between -90 and 90'),
    ])
    .default([0, 0]),
});

const venueSchema = z.object({
  name:          z.string().trim().max(200).optional().default(''),
  address:       z.string().trim().max(300).optional().default(''),
  city:          z.string().trim().max(100).optional().default(''),
  state:         z.string().trim().max(100).optional().default(''),
  country:       z.string().trim().max(100).optional().default(''),
  countryCode:   z.string().trim().length(2).toUpperCase().optional().or(z.literal('')).default(''),
  zipCode:       z.string().trim().max(20).optional().default(''),
  googleMapsUrl: z.string().trim().url().optional().or(z.literal('')).default(''),
  googlePlaceId: z.string().trim().optional().default(''),
  coordinates:   coordinatesSchema.optional(),
});

const scheduleItemSchema = z.object({
  title:       z.string().trim().min(1).max(150),
  startTime:   z.string().datetime({ message: 'startTime must be an ISO 8601 datetime' }),
  endTime:     z.string().datetime().optional(),
  speaker:     z.string().trim().max(100).optional().default(''),
  location:    z.string().trim().max(100).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
});

const faqSchema = z.object({
  question: z.string().trim().min(5).max(300),
  answer:   z.string().trim().min(5).max(1000),
});

export const createEventSchema = z.object({
  title:       z.string().trim().min(5, 'Title must be at least 5 characters').max(150),
  description: z.string().trim().min(20, 'Description must be at least 20 characters').max(10000),
  summary:     z.string().trim().max(300).optional().default(''),
  categoryId:  objectId,
  eventType:   z.enum(['in-person', 'online', 'hybrid']).default('in-person'),
  startDateTime: z.string().datetime({ message: 'startDateTime must be an ISO 8601 datetime' }),
  endDateTime:   z.string().datetime({ message: 'endDateTime must be an ISO 8601 datetime' }),
  timezone:      z.string().trim().default('UTC'),
  doorOpenTime:  z.string().datetime().optional(),
  venue:         venueSchema.optional(),
  onlineLink:    z.string().trim().url().optional().or(z.literal('')),
  tags:          z.array(z.string().trim().max(50)).max(15).optional().default([]),
  language:      z.string().trim().default('en'),
  ageRestriction: z.number().int().min(0).max(21).optional().default(0),
  coverImage:    imageSchema.optional(),
  schedule:      z.array(scheduleItemSchema).max(50).optional().default([]),
  faqs:          z.array(faqSchema).max(20).optional().default([]),
  seoTitle:      z.string().trim().max(70).optional().default(''),
  seoDescription: z.string().trim().max(160).optional().default(''),
}).refine(
  (d) => new Date(d.endDateTime) > new Date(d.startDateTime),
  { message: 'endDateTime must be after startDateTime', path: ['endDateTime'] }
);

export const updateEventSchema = createEventSchema.partial();

export const publishEventSchema = z.object({
  isApproved: z.boolean().optional(),
});

export const eventFilterSchema = z.object({
  page:        z.string().regex(/^\d+$/).transform(Number).optional().default('1'),
  limit:       z.string().regex(/^\d+$/).transform(Number).optional().default('20'),
  sort:        z.string().optional().default('-startDateTime'),
  status:      z.enum(['draft', 'published', 'cancelled', 'completed']).optional(),
  categoryId:  objectId.optional(),
  city:        z.string().trim().optional(),
  eventType:   z.enum(['in-person', 'online', 'hybrid']).optional(),
  isFree:      z.string().transform((v) => v === 'true').optional(),
  isFeatured:  z.string().transform((v) => v === 'true').optional(),
  minPrice:    z.string().regex(/^\d+$/).transform(Number).optional(),
  maxPrice:    z.string().regex(/^\d+$/).transform(Number).optional(),
  from:        z.string().datetime().optional(),
  to:          z.string().datetime().optional(),
  tags:        z.string().optional(),
  language:    z.string().optional(),
  q:           z.string().trim().optional(),
}).optional();

export const objectIdParamSchema = z.object({
  id: objectId,
});

export const slugParamSchema = z.object({
  slug: z.string().trim().min(1),
});
