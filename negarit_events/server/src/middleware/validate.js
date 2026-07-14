/**
 * validate.js — Zod Request Validation Middleware
 *
 * Wraps a Zod schema and validates the specified part of the request
 * (body, query, or params). On failure it throws a 422 ApiError with
 * field-level error details that map directly to form fields on the frontend.
 *
 * Usage:
 *   import { validate } from '../middleware/validate.js';
 *   import { createEventSchema } from '../validators/event.validator.js';
 *
 *   router.post('/events',
 *     protect,
 *     authorize('organizer'),
 *     validate(createEventSchema),       // validates req.body by default
 *     createEvent
 *   );
 *
 *   // Validate query params instead:
 *   router.get('/events', validate(eventFilterSchema, 'query'), listEvents);
 *
 *   // Validate route params:
 *   router.get('/events/:id', validate(objectIdSchema, 'params'), getEvent);
 */

import { ZodError } from 'zod';
import { ApiError } from '../utils/apiError.js';

/**
 * @param {import('zod').ZodTypeAny} schema       - Zod schema to validate against
 * @param {'body'|'query'|'params'} [source='body'] - Which part of req to validate
 * @returns {import('express').RequestHandler}
 */
export const validate = (schema, source = 'body') => (req, res, next) => {
  try {
    // safeParse returns { success, data, error } — never throws
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      // Normalise Zod issues into { field, message } shape
      const errors = result.error.issues.map((issue) => ({
        field:   issue.path.join('.') || source,
        message: issue.message,
      }));
      return next(new ApiError(422, 'Validation failed', errors));
    }

    // Replace the raw input with the parsed (coerced + default-filled) data
    req[source] = result.data;
    next();
  } catch (err) {
    // Defensive: ZodError shouldn't reach here since we use safeParse
    if (err instanceof ZodError) {
      return next(new ApiError(422, 'Validation error', err.issues));
    }
    next(err);
  }
};
