/**
 * catchAsync.js — Async Route Handler Wrapper
 *
 * Eliminates repetitive try/catch blocks in every controller.
 * Wraps an async Express handler and forwards any rejected promise
 * to next(err), which routes it to the global error handler.
 *
 * Without this wrapper every async controller needs:
 *   try { ... } catch (err) { next(err); }
 *
 * With this wrapper:
 *   export const getEvent = catchAsync(async (req, res, next) => {
 *     const event = await Event.findById(req.params.id);
 *     ...
 *   });
 *
 * @param {Function} fn - Async Express route handler (req, res, next) => Promise
 * @returns {Function}  - Standard Express middleware that never throws
 */
const catchAsync = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export default catchAsync;
