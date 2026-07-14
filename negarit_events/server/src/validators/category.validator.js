/**
 * category.validator.js — Zod Schemas for Category Routes
 */
import { z } from 'zod';

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid MongoDB ObjectId');

export const createCategorySchema = z.object({
  name:        z.string().trim().min(2, 'Name must be at least 2 characters').max(50),
  description: z.string().trim().max(200).optional().default(''),
  icon:        z.string().trim().max(200).optional().default('tag'),
  color:       z
    .string()
    .trim()
    .regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/, 'Color must be a valid hex code')
    .optional()
    .default('#6366f1'),
  sortOrder:   z.number().int().min(0).optional().default(0),
  isActive:    z.boolean().optional().default(true),
  parentId:    objectId.optional().nullable(),
});

export const updateCategorySchema = createCategorySchema.partial();

export const categoryListQuerySchema = z.object({
  page:      z.string().regex(/^\d+$/).transform(Number).optional().default('1'),
  limit:     z.string().regex(/^\d+$/).transform(Number).optional().default('50'),
  isActive:  z.string().transform((v) => v === 'true').optional(),
  parentId:  objectId.optional(),
  sort:      z.string().optional().default('sortOrder'),
});

export const objectIdParamSchema = z.object({
  id: objectId,
});

export const slugParamSchema = z.object({
  slug: z.string().trim().min(1),
});
