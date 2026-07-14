/**
 * apiError.js — Custom Application Error Class
 *
 * Extends the native Error so every intentional HTTP error thrown
 * in the application carries a consistent shape:
 *   { statusCode, status, message, errors[], isOperational }
 *
 * "isOperational" distinguishes expected errors (bad input, not found,
 * unauthorized) from unexpected programmer errors (bugs, unhandled
 * rejections). The global error handler uses this flag to decide
 * whether to send a detailed response or a generic 500.
 *
 * Usage in a controller:
 *   throw new ApiError(404, 'Event not found');
 *   throw new ApiError(422, 'Validation failed', validationErrors);
 */

export class ApiError extends Error {
  /**
   * @param {number}   statusCode  - HTTP status code (4xx / 5xx)
   * @param {string}   message     - Human-readable error message
   * @param {Array}    [errors=[]] - Optional array of field-level errors
   *                                 e.g. from Zod: [{ field, message }]
   * @param {string}   [stack]     - Optional stack override (rarely needed)
   */
  constructor(statusCode, message, errors = [], stack = '') {
    super(message);

    this.statusCode    = statusCode;
    this.status        = statusCode >= 500 ? 'error' : 'fail';
    this.message       = message;
    this.errors        = errors;   // field-level validation details
    this.isOperational = true;     // expected, handled error

    if (stack) {
      this.stack = stack;
    } else {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

// ── Convenience factory helpers ───────────────────────────────────────────────
// These keep controller code concise and readable.

/** 400 Bad Request */
export const badRequest = (message = 'Bad request', errors = []) =>
  new ApiError(400, message, errors);

/** 401 Unauthorized — not authenticated */
export const unauthorized = (message = 'Authentication required') =>
  new ApiError(401, message);

/** 403 Forbidden — authenticated but not permitted */
export const forbidden = (message = 'You do not have permission to perform this action') =>
  new ApiError(403, message);

/** 404 Not Found */
export const notFound = (resource = 'Resource') =>
  new ApiError(404, `${resource} not found`);

/** 409 Conflict — duplicate resource */
export const conflict = (message = 'Resource already exists') =>
  new ApiError(409, message);

/** 422 Unprocessable Entity — validation errors */
export const unprocessable = (message = 'Validation failed', errors = []) =>
  new ApiError(422, message, errors);

/** 429 Too Many Requests */
export const tooManyRequests = (message = 'Too many requests, please try again later') =>
  new ApiError(429, message);

/** 500 Internal Server Error */
export const internal = (message = 'Internal server error') =>
  new ApiError(500, message);
