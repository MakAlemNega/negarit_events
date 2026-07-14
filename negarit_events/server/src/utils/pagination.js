/**
 * pagination.js — Pagination Helpers
 *
 * Centralises the logic for turning raw query-string params into
 * safe, bounded skip/limit values and building the meta object
 * that goes into sendPaginated().
 *
 * Usage in a controller:
 *   const { page, limit, skip } = getPaginationParams(req.query);
 *   const [data, total] = await Promise.all([
 *     Event.find(filter).skip(skip).limit(limit),
 *     Event.countDocuments(filter),
 *   ]);
 *   return sendPaginated(res, 'Events fetched', data, { page, limit, total });
 */

// ── Constants ─────────────────────────────────────────────────────────────────
const DEFAULT_PAGE  = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT     = 100;  // prevents clients from requesting thousands of docs

/**
 * Parse and sanitise pagination parameters from req.query.
 *
 * @param {object} query        - req.query (or any plain object)
 * @param {string} [query.page]  - Requested page number (1-based)
 * @param {string} [query.limit] - Items per page
 * @returns {{ page: number, limit: number, skip: number }}
 */
export const getPaginationParams = (query = {}) => {
  const page  = Math.max(1, parseInt(query.page,  10) || DEFAULT_PAGE);
  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, parseInt(query.limit, 10) || DEFAULT_LIMIT)
  );
  const skip  = (page - 1) * limit;

  return { page, limit, skip };
};

/**
 * Build a sort object from a query string value.
 *
 * Supports comma-separated fields with optional leading '-' for descending:
 *   "createdAt"        → { createdAt: 1 }
 *   "-createdAt"       → { createdAt: -1 }
 *   "-startDateTime,title" → { startDateTime: -1, title: 1 }
 *
 * Falls back to the provided default if the sort param is empty/missing.
 *
 * @param {string} [sortQuery]        - Raw sort string from req.query.sort
 * @param {object} [defaultSort]      - Fallback sort object
 * @returns {object}                  - Mongoose-compatible sort object
 */
export const getSortParams = (sortQuery = '', defaultSort = { createdAt: -1 }) => {
  if (!sortQuery || typeof sortQuery !== 'string') return defaultSort;

  const sortObj = {};
  sortQuery.split(',').forEach((field) => {
    const trimmed = field.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('-')) {
      sortObj[trimmed.slice(1)] = -1;
    } else {
      sortObj[trimmed] = 1;
    }
  });

  return Object.keys(sortObj).length > 0 ? sortObj : defaultSort;
};
