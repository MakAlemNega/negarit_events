/**
 * Models barrel export
 *
 * Import from this file throughout the application to avoid
 * long relative import paths and to ensure models are registered
 * with Mongoose before any queries run.
 *
 * Usage:
 *   import { User, Event, Booking } from '../models/index.js';
 */

export { default as User }         from './User.js';
export { default as Category }     from './Category.js';
export { default as Event }        from './Event.js';
export { default as Ticket }       from './Ticket.js';
export { default as Booking }      from './Booking.js';
export { default as Payment }      from './Payment.js';
export { default as Review }       from './Review.js';
export { default as Notification } from './Notification.js';
export { default as Favorite }     from './Favorite.js';
