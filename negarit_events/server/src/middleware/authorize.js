/**
 * authorize.js — Role-Based Access Control Middleware
 *
 * Must be used AFTER protect() — it assumes req.user is already populated.
 *
 * Usage:
 *   // Only admins
 *   router.delete('/users/:id', protect, authorize('admin'), deleteUser);
 *
 *   // Organizers OR admins
 *   router.post('/events', protect, authorize('organizer', 'admin'), createEvent);
 *
 * Role hierarchy (loosely enforced — each route declares its own requirements):
 *   user < organizer < admin
 */

import { ApiError } from '../utils/apiError.js';

/**
 * Returns an Express middleware that allows only the specified roles.
 *
 * @param  {...string} allowedRoles  - One or more role strings
 * @returns {import('express').RequestHandler}
 */
const authorize = (...allowedRoles) => (req, res, next) => {
  // protect() must run first — defensive check
  if (!req.user) {
    return next(new ApiError(401, 'Authentication required.'));
  }

  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new ApiError(
        403,
        `Access denied. Required role: [${allowedRoles.join(', ')}]. Your role: ${req.user.role}.`
      )
    );
  }

  next();
};

export default authorize;
