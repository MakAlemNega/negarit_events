/**
 * event.controller.js — Event CRUD Controller
 *
 * Handlers:
 *  listEvents        GET  /events
 *  getFeaturedEvents GET  /events/featured
 *  getTrendingEvents GET  /events/trending
 *  getEvent          GET  /events/:slug
 *  createEvent       POST /events
 *  updateEvent       PUT  /events/:id
 *  publishEvent      PATCH /events/:id/publish
 *  cancelEvent       PATCH /events/:id/cancel
 *  deleteEvent       DELETE /events/:id
 *  getMyEvents       GET  /events/me  (organizer)
 *  getEventAttendees GET  /events/:id/attendees
 *  checkInTicket     POST /events/:id/check-in/:code
 */

import { Event }    from '../models/index.js';
import { Category } from '../models/index.js';
import catchAsync   from '../utils/catchAsync.js';
import { ApiError } from '../utils/apiError.js';
import {
  sendSuccess,
  sendCreated,
  sendNoContent,
  sendPaginated,
} from '../utils/apiResponse.js';
import { getPaginationParams, getSortParams } from '../utils/pagination.js';
import { Booking } from '../models/index.js';

// ── helpers ───────────────────────────────────────────────────────────────────

const buildEventFilter = (query, extra = {}) => {
  const filter = { ...extra };

  if (query.status)     filter.status     = query.status;
  if (query.categoryId) filter.categoryId = query.categoryId;
  if (query.eventType)  filter.eventType  = query.eventType;
  if (query.city)       filter['venue.city'] = new RegExp(query.city, 'i');
  if (query.language)   filter.language   = query.language;

  if (query.isFree !== undefined)
    filter['ticketPriceSummary.isFree'] = query.isFree;

  if (query.isFeatured !== undefined)
    filter.isFeatured = query.isFeatured;

  if (query.minPrice !== undefined)
    filter['ticketPriceSummary.priceMin'] = { $gte: query.minPrice };

  if (query.maxPrice !== undefined)
    filter['ticketPriceSummary.priceMax'] = { $lte: query.maxPrice };

  if (query.from || query.to) {
    filter.startDateTime = {};
    if (query.from) filter.startDateTime.$gte = new Date(query.from);
    if (query.to)   filter.startDateTime.$lte = new Date(query.to);
  }

  if (query.tags) {
    const tagList = query.tags.split(',').map((t) => t.trim()).filter(Boolean);
    if (tagList.length) filter.tags = { $in: tagList };
  }

  if (query.q) {
    filter.$text = { $search: query.q };
  }

  return filter;
};

// ── listEvents ────────────────────────────────────────────────────────────────

export const listEvents = catchAsync(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const sort   = getSortParams(req.query.sort, { startDateTime: 1 });

  // Public listing only shows published + approved events
  const filter = buildEventFilter(req.query, {
    status:     'published',
    isApproved: true,
  });

  const [data, total] = await Promise.all([
    Event.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('categoryId', 'name slug icon color')
      .populate('organizerId', 'name avatar')
      .select('-onlineLink -__v'),
    Event.countDocuments(filter),
  ]);

  return sendPaginated(res, 'Events retrieved.', data, { page, limit, total });
});

// ── getFeaturedEvents ─────────────────────────────────────────────────────────

export const getFeaturedEvents = catchAsync(async (req, res) => {
  const now = new Date();
  const data = await Event.find({
    status:       'published',
    isApproved:   true,
    isFeatured:   true,
    $or: [{ featuredUntil: null }, { featuredUntil: { $gt: now } }],
    startDateTime: { $gte: now },
  })
    .sort({ startDateTime: 1 })
    .limit(12)
    .populate('categoryId', 'name slug icon color')
    .populate('organizerId', 'name avatar')
    .select('-onlineLink -__v');

  return sendSuccess(res, 200, 'Featured events retrieved.', data);
});

// ── getTrendingEvents ─────────────────────────────────────────────────────────

export const getTrendingEvents = catchAsync(async (req, res) => {
  const data = await Event.find({
    status:        'published',
    isApproved:    true,
    startDateTime: { $gte: new Date() },
  })
    .sort({ viewCount: -1, bookmarkCount: -1, totalTicketsSold: -1 })
    .limit(12)
    .populate('categoryId', 'name slug icon color')
    .populate('organizerId', 'name avatar')
    .select('-onlineLink -__v');

  return sendSuccess(res, 200, 'Trending events retrieved.', data);
});

// ── getEvent ──────────────────────────────────────────────────────────────────

export const getEvent = catchAsync(async (req, res) => {
  const event = await Event.findOne({ slug: req.params.slug })
    .populate('categoryId', 'name slug icon color')
    .populate('organizerId', 'name avatar bio socialLinks')
    .select('-__v');

  if (!event) throw new ApiError(404, 'Event not found.');

  // Only expose online link to users with a confirmed booking
  let hasBooking = false;
  if (req.user) {
    const booking = await Booking.findOne({
      userId:  req.user._id,
      eventId: event._id,
      status:  { $in: ['confirmed', 'completed'] },
    });
    hasBooking = !!booking;
  }

  // Increment view count atomically (fire-and-forget)
  Event.findByIdAndUpdate(event._id, { $inc: { viewCount: 1 } }).exec();

  // Build response — include onlineLink only when entitled
  const eventObj = event.toJSON();
  if (!hasBooking) delete eventObj.onlineLink;

  return sendSuccess(res, 200, 'Event retrieved.', eventObj);
});

// ── createEvent ───────────────────────────────────────────────────────────────

export const createEvent = catchAsync(async (req, res) => {
  const event = await Event.create({
    ...req.body,
    organizerId: req.user._id,
    status:      'draft',
    isApproved:  false,
  });

  return sendCreated(res, 'Event created.', event);
});

// ── updateEvent ───────────────────────────────────────────────────────────────

export const updateEvent = catchAsync(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) throw new ApiError(404, 'Event not found.');

  // Only the owning organizer or an admin can edit
  if (
    req.user.role !== 'admin' &&
    event.organizerId.toString() !== req.user._id.toString()
  ) {
    throw new ApiError(403, 'You can only edit your own events.');
  }

  // Prevent editing cancelled or completed events
  if (['cancelled', 'completed'].includes(event.status)) {
    throw new ApiError(400, `Cannot edit a ${event.status} event.`);
  }

  // If title changes, clear slug so pre-save regenerates it
  if (req.body.title && req.body.title !== event.title) {
    req.body.slug = undefined;
  }

  Object.assign(event, req.body);
  await event.save();

  return sendSuccess(res, 200, 'Event updated.', event);
});

// ── publishEvent ──────────────────────────────────────────────────────────────

export const publishEvent = catchAsync(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) throw new ApiError(404, 'Event not found.');

  if (
    req.user.role !== 'admin' &&
    event.organizerId.toString() !== req.user._id.toString()
  ) {
    throw new ApiError(403, 'You can only publish your own events.');
  }

  if (event.status === 'published') {
    throw new ApiError(400, 'Event is already published.');
  }

  if (['cancelled', 'completed'].includes(event.status)) {
    throw new ApiError(400, `Cannot publish a ${event.status} event.`);
  }

  // Free events auto-approve; paid events need admin approval
  const isFree = event.ticketPriceSummary?.isFree !== false;
  event.status     = 'published';
  event.isApproved = isFree ? true : (req.body.isApproved ?? false);
  await event.save();

  // Increment category event count
  if (event.isApproved) {
    Category.findByIdAndUpdate(event.categoryId, { $inc: { eventCount: 1 } }).exec();
  }

  return sendSuccess(res, 200, 'Event published.', event);
});

// ── cancelEvent ───────────────────────────────────────────────────────────────

export const cancelEvent = catchAsync(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) throw new ApiError(404, 'Event not found.');

  if (
    req.user.role !== 'admin' &&
    event.organizerId.toString() !== req.user._id.toString()
  ) {
    throw new ApiError(403, 'You can only cancel your own events.');
  }

  if (event.status === 'cancelled') {
    throw new ApiError(400, 'Event is already cancelled.');
  }

  if (event.status === 'completed') {
    throw new ApiError(400, 'Cannot cancel a completed event.');
  }

  const wasPublished = event.status === 'published' && event.isApproved;

  event.status             = 'cancelled';
  event.cancellationReason = req.body.reason || '';
  event.cancelledAt        = new Date();
  event.cancelledBy        = req.user._id;
  await event.save();

  // Decrement category event count if it was live
  if (wasPublished) {
    Category.findByIdAndUpdate(event.categoryId, { $inc: { eventCount: -1 } }).exec();
  }

  return sendSuccess(res, 200, 'Event cancelled.', { _id: event._id, status: event.status });
});

// ── deleteEvent ───────────────────────────────────────────────────────────────

export const deleteEvent = catchAsync(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) throw new ApiError(404, 'Event not found.');

  // Only admins can hard-delete; organizers must cancel instead
  if (req.user.role !== 'admin') {
    throw new ApiError(403, 'Only admins can permanently delete events.');
  }

  const wasPublished = event.status === 'published' && event.isApproved;
  await event.deleteOne();

  if (wasPublished) {
    Category.findByIdAndUpdate(event.categoryId, { $inc: { eventCount: -1 } }).exec();
  }

  return sendNoContent(res);
});

// ── getMyEvents ───────────────────────────────────────────────────────────────

export const getMyEvents = catchAsync(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const sort   = getSortParams(req.query.sort, { createdAt: -1 });
  const filter = buildEventFilter(req.query, { organizerId: req.user._id });

  const [data, total] = await Promise.all([
    Event.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('categoryId', 'name slug icon color')
      .select('-onlineLink -__v'),
    Event.countDocuments(filter),
  ]);

  return sendPaginated(res, 'Your events retrieved.', data, { page, limit, total });
});

// ── getEventAttendees ─────────────────────────────────────────────────────────

export const getEventAttendees = catchAsync(async (req, res) => {
  const event = await Event.findById(req.params.id).select('organizerId');
  if (!event) throw new ApiError(404, 'Event not found.');

  if (
    req.user.role !== 'admin' &&
    event.organizerId.toString() !== req.user._id.toString()
  ) {
    throw new ApiError(403, 'You can only view attendees for your own events.');
  }

  const { page, limit, skip } = getPaginationParams(req.query);

  const [data, total] = await Promise.all([
    Booking.find({ eventId: req.params.id, status: { $in: ['confirmed', 'completed'] } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('userId', 'name email avatar')
      .select('bookingReference attendeeName attendeeEmail items status createdAt'),
    Booking.countDocuments({
      eventId: req.params.id,
      status:  { $in: ['confirmed', 'completed'] },
    }),
  ]);

  return sendPaginated(res, 'Attendees retrieved.', data, { page, limit, total });
});

// ── checkInTicket ─────────────────────────────────────────────────────────────

export const checkInTicket = catchAsync(async (req, res) => {
  const { code } = req.params;

  const booking = await Booking.findOne({
    'items.seats.ticketCode': code,
    eventId: req.params.id,
    status:  'confirmed',
  });

  if (!booking) throw new ApiError(404, 'Ticket not found or booking not confirmed.');

  // Find the specific seat
  let targetSeat = null;
  for (const item of booking.items) {
    const seat = item.seats.find((s) => s.ticketCode === code);
    if (seat) { targetSeat = seat; break; }
  }

  if (!targetSeat) throw new ApiError(404, 'Ticket not found.');
  if (targetSeat.status === 'used') throw new ApiError(400, 'Ticket has already been used.');
  if (targetSeat.status !== 'active') throw new ApiError(400, `Ticket status is: ${targetSeat.status}.`);

  // Mark as used
  await Booking.findOneAndUpdate(
    { 'items.seats.ticketCode': code },
    {
      $set: {
        'items.$[item].seats.$[seat].status':      'used',
        'items.$[item].seats.$[seat].checkedInAt': new Date(),
        'items.$[item].seats.$[seat].checkedInBy': req.user._id,
      },
    },
    {
      arrayFilters: [
        { 'item.seats.ticketCode': code },
        { 'seat.ticketCode':       code },
      ],
    }
  );

  return sendSuccess(res, 200, 'Ticket checked in successfully.', {
    ticketCode: code,
    checkedInAt: new Date(),
  });
});
