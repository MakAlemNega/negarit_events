/**
 * apiResponse.js — Consistent HTTP Response Helpers
 *
 * Every successful API response follows the same envelope so the
 * frontend can rely on a predictable structure:
 *
 *   {
 *     "success": true,
 *     "message": "Event created",
 *     "data":    { ... },
 *     "meta":    { page, limit, total, totalPages }  ← paginated only
 *   }
 *
 * Usage in a controller:
 *   return sendSuccess(res, 201, 'Event created', event);
 *   return sendPaginated(res, events, { page, limit, total });
 */

/**
 * Send a successful JSON response.
 *
 * @param {import('express').Response} res
 * @param {number} statusCode    - HTTP 2xx status code
 * @param {string} message       - Human-readable success message
 * @param {*}      [data=null]   - Response payload
 * @param {object} [meta={}]     - Optional extra metadata
 */
export const sendSuccess = (res, statusCode, message, data = null, meta = {}) => {
  const body = {
    success: true,
    message,
    ...(data !== null && { data }),
    ...(Object.keys(meta).length > 0 && { meta }),
  };
  return res.status(statusCode).json(body);
};

/**
 * Send a 200 OK response.
 * Shorthand for the most common case.
 */
export const sendOk = (res, message, data = null, meta = {}) =>
  sendSuccess(res, 200, message, data, meta);

/**
 * Send a 201 Created response.
 */
export const sendCreated = (res, message, data = null) =>
  sendSuccess(res, 201, message, data);

/**
 * Send a 204 No Content response.
 * Used for DELETE operations that return nothing.
 */
export const sendNoContent = (res) => res.status(204).send();

/**
 * Send a paginated list response.
 * Always 200 OK; attaches standardised pagination meta.
 *
 * @param {import('express').Response} res
 * @param {string}  message
 * @param {Array}   data        - Array of items for the current page
 * @param {object}  pagination
 * @param {number}  pagination.page        - Current page (1-based)
 * @param {number}  pagination.limit       - Items per page
 * @param {number}  pagination.total       - Total matching documents
 */
export const sendPaginated = (res, message, data, { page, limit, total }) => {
  const totalPages = Math.ceil(total / limit);

  return res.status(200).json({
    success: true,
    message,
    data,
    meta: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  });
};
