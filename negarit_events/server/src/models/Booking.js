/**
 * Booking.js — Booking Mongoose Model
 *
 * Represents a single purchase transaction by a user for one event.
 * One booking contains one or more line items (ticket tiers + quantities).
 * Each physical seat gets its own QR code embedded in a ticketSeat sub-doc.
 *
 * ── Status lifecycle ─────────────────────────────────────────────────────────
 *  pending → confirmed → completed   (event ends)
 *                      → cancelled   (user or organizer cancels)
 *                      → refunded    (full refund processed)
 *                      → partially_refunded
 *  pending → cancelled               (payment fails / expiresAt passes)
 *
 * ── Cross-collection hooks ────────────────────────────────────────────────────
 *  post-save: when status transitions to 'confirmed'
 *    → Event.totalTicketsSold incremented via $inc
 *  post-save: when status transitions to 'cancelled' or 'refunded'
 *    from 'confirmed' → Event.totalTicketsSold decremented via $inc
 *
 * ── Relationships ─────────────────────────────────────────────────────────────
 *  Many-to-One → User     (userId)
 *  Many-to-One → Event    (eventId)
 *  Many-to-One → Payment  (paymentId — set after payment confirmed)
 *  Embeds      → BookingItem[]  (line items with per-seat QR codes)
 */

import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

// ── Sub-schema: individual ticket seat ───────────────────────────────────────

/**
 * ticketSeatSchema
 *
 * One physical seat / entry pass within a booking line item.
 * length(seats) must always equal bookingItem.quantity.
 *
 *  ticketCode  — UUID encoded in the QR code printed on the ticket PDF.
 *                Globally unique, never reused, persists after refund for audit.
 *  status      — active | used | cancelled | refunded
 *  checkedInAt — UTC timestamp set when the QR code is scanned at entry.
 *  checkedInBy — User (organizer / staff) who performed the check-in scan.
 */
const ticketSeatSchema = new mongoose.Schema(
  {
    ticketCode: {
      type: String,
      default: () => uuidv4(),
    },
    status: {
      type: String,
      enum: ['active', 'used', 'cancelled', 'refunded'],
      default: 'active',
    },
    checkedInAt: { type: Date, default: null },
    checkedInBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { _id: true }
);

// ── Sub-schema: booking line item ────────────────────────────────────────────

/**
 * bookingItemSchema
 *
 * One ticket tier + quantity within a booking.
 * Price and tier name are snapshotted at purchase time so later
 * tier edits never retroactively alter historical records.
 *
 *  ticketTierId — ObjectId ref to the Ticket tier document.
 *  tierName     — Snapshot of Ticket.name at purchase time.
 *  unitPrice    — Snapshot of Ticket.price (cents) at purchase time.
 *  currency     — ISO 4217 code.
 *  quantity     — Number of seats purchased in this line item.
 *  seats[]      — One ticketSeat per quantity unit.
 *  subtotal     — quantity × unitPrice (cents).
 */
const bookingItemSchema = new mongoose.Schema(
  {
    ticketTierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ticket',
      required: [true, 'Ticket tier reference is required'],
    },
    tierName: {
      type: String,
      required: [true, 'Tier name snapshot is required'],
      trim: true,
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price snapshot is required'],
      min: 0,
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
    },
    seats: {
      type: [ticketSeatSchema],
      default: [],
    },
    subtotal: {
      type: Number,
      required: [true, 'Subtotal is required'],
      min: 0,
    },
  },
  { _id: true }
);

// ── Sub-schema: promo code snapshot ──────────────────────────────────────────

/**
 * promoCodeSchema
 *
 * Snapshot of the promotional code applied at checkout.
 * Stored inline (not as a ref) so the discount details are preserved
 * even if the promo code is later deleted from the system.
 *
 *  code          — The code string the user entered. e.g. "LAUNCH20"
 *  discountType  — 'percentage' | 'fixed'
 *  discountValue — Percentage (0–100) or fixed amount in cents.
 *  discountAmount— Actual amount deducted from this booking (cents).
 */
const promoCodeSchema = new mongoose.Schema(
  {
    code: { type: String, trim: true, uppercase: true },
    discountType: { type: String, enum: ['percentage', 'fixed'] },
    discountValue: { type: Number, min: 0 },
    discountAmount: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

// ── Main schema ───────────────────────────────────────────────────────────────

const bookingSchema = new mongoose.Schema(
  {
    // ── Participants ───────────────────────────────────────────────────────────

    /**
     * userId
     * The user who made the booking.
     * Required. Indexed — drives the user's "My Tickets" dashboard query.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },

    /**
     * eventId
     * The event being booked.
     * Required. Indexed — drives the organizer's attendee list query.
     */
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: [true, 'Event reference is required'],
      index: true,
    },

    /**
     * paymentId
     * Reference to the Payment document created at checkout.
     * Null for free bookings (no payment required).
     * Set by the payment service after the PaymentIntent is created.
     */
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },

    // ── Reference ─────────────────────────────────────────────────────────────

    /**
     * bookingReference
     * Human-readable booking ID shown to users: e.g. "NE-00014392"
     * Printed on tickets and used by support to look up orders.
     * Auto-generated in the pre-save hook. Unique.
     */
    bookingReference: {
      type: String,
      unique: true,
      trim: true,
    },

    // ── Line items ─────────────────────────────────────────────────────────────

    /**
     * items
     * Array of booking line items — one per ticket tier purchased.
     * Must contain at least one item. Each item embeds per-seat QR codes.
     */
    items: {
      type: [bookingItemSchema],
      required: [true, 'Booking must have at least one item'],
      validate: {
        validator: (v) => v.length >= 1,
        message: 'A booking must have at least one item',
      },
    },

    // ── Financials ─────────────────────────────────────────────────────────────

    /**
     * subtotal
     * Sum of all item subtotals before fees and discounts (cents).
     */
    subtotal: {
      type: Number,
      required: [true, 'Subtotal is required'],
      min: 0,
    },

    /**
     * serviceFee
     * Platform fee charged on top of the ticket price (cents).
     * Calculated as STRIPE_PLATFORM_FEE_PERCENT × subtotal.
     */
    serviceFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * discount
     * Total discount applied from the promo code (cents).
     */
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * total
     * Final amount charged: subtotal + serviceFee − discount (cents).
     * 0 for free bookings.
     */
    total: {
      type: Number,
      required: [true, 'Total is required'],
      min: 0,
    },

    /**
     * currency
     * ISO 4217 code matching the ticket tier currency.
     */
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
    },

    // ── Promo code ─────────────────────────────────────────────────────────────

    /**
     * promoCode
     * Snapshot of the promotional code applied at checkout.
     * Null when no promo code was used.
     * See promoCodeSchema for field documentation.
     */
    promoCode: {
      type: promoCodeSchema,
      default: null,
    },

    // ── Status ─────────────────────────────────────────────────────────────────

    /**
     * status
     * Controls what the user and organizer can do with this booking.
     *
     *  pending           — checkout started, payment not yet confirmed.
     *  confirmed         — payment succeeded; tickets are active.
     *  cancelled         — cancelled before confirmation, or by user/organizer.
     *  refunded          — full refund processed.
     *  partially_refunded— some seats refunded, others still active.
     *  completed         — event ended; booking archived.
     */
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled', 'refunded', 'partially_refunded', 'completed'],
      default: 'pending',
      index: true,
    },

    /**
     * expiresAt
     * UTC datetime after which a pending booking is automatically cancelled.
     * Set to now + 15 minutes on booking creation.
     * A background job (or TTL index on a separate collection) scans for
     * expired pending bookings and cancels them, releasing inventory.
     * Null for confirmed/completed bookings.
     */
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },

    // ── Refund tracking ────────────────────────────────────────────────────────

    /**
     * refundReason
     * Plain-text reason provided by user or organizer when requesting a refund.
     */
    refundReason: { type: String, trim: true, default: '' },

    /**
     * refundRequestedAt
     * UTC timestamp when the refund was first requested.
     */
    refundRequestedAt: { type: Date, default: null },

    /**
     * refundedAt
     * UTC timestamp when the refund was fully processed by Stripe.
     */
    refundedAt: { type: Date, default: null },

    /**
     * refundAmount
     * Total amount refunded in cents (may be less than total for partial refunds).
     */
    refundAmount: { type: Number, default: 0, min: 0 },

    // ── Attendee contact snapshot ──────────────────────────────────────────────

    /**
     * attendeeName / attendeeEmail / attendeePhone
     * Snapshotted from the user's profile at booking time.
     * Used for organizer CSV exports and check-in lists.
     * Preserves data even if the user later edits their profile.
     */
    attendeeName: { type: String, trim: true, default: '' },
    attendeeEmail: { type: String, trim: true, lowercase: true, default: '' },
    attendeePhone: { type: String, trim: true, default: '' },

    /**
     * specialRequests
     * Free-text field for dietary requirements, accessibility needs, etc.
     * Max 500 chars.
     */
    specialRequests: {
      type: String,
      trim: true,
      maxlength: [500, 'Special requests cannot exceed 500 characters'],
      default: '',
    },

    // ── Delivery ───────────────────────────────────────────────────────────────

    /**
     * confirmationSentAt
     * UTC timestamp when the booking confirmation + QR code email was sent.
     * Null until the email is dispatched. Used to avoid duplicate sends.
     */
    confirmationSentAt: { type: Date, default: null },

    /**
     * ticketPdfUrl
     * Cloudinary URL of the generated PDF ticket (if PDF delivery is enabled).
     * Generated asynchronously after payment confirmation.
     */
    ticketPdfUrl: { type: String, trim: true, default: '' },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

/** User's ticket list — newest confirmed bookings first */
bookingSchema.index({ userId: 1, status: 1, createdAt: -1 });

/** Organizer's attendee list — all confirmed bookings for an event */
bookingSchema.index({ eventId: 1, status: 1 });

/** Support lookup by human-readable reference */
bookingSchema.index({ bookingReference: 1 });

/** QR code check-in scan — must be fast */
bookingSchema.index({ 'items.seats.ticketCode': 1 });

/** Webhook / payment reconciliation */
bookingSchema.index({ paymentId: 1 });

/** Background job: find expired pending bookings */
bookingSchema.index({ status: 1, expiresAt: 1 });

/** Admin booking list — newest first */
bookingSchema.index({ createdAt: -1 });

// ── Pre-save hook: generate booking reference ────────────────────────────────

bookingSchema.pre('save', function (next) {
  if (!this.bookingReference) {
    // Append last 8 digits of timestamp for readability: "NE-00014392"
    const seq = Date.now().toString().slice(-8);
    this.bookingReference = `NE-${seq}`;
  }
  next();
});

// ── Post-save hook: sync Event.totalTicketsSold ───────────────────────────────

/**
 * When a booking transitions to 'confirmed'  → increment Event.totalTicketsSold
 * When a booking transitions from 'confirmed'
 *   to 'cancelled' or 'refunded'             → decrement Event.totalTicketsSold
 *
 * Uses this.isModified('status') and tracks the previous status stored as
 * _previousStatus (set in a pre-save hook below).
 */
bookingSchema.pre('save', function (next) {
  // Track previous status for use in the post-save hook
  if (this.isModified('status')) {
    this._previousStatus = this.$__.activePaths?.states?.modify?.status
      ? undefined
      : this.status;
    this._statusChanged = true;
  }
  next();
});

bookingSchema.post('save', async function () {
  if (!this._statusChanged) return;

  const totalTickets = this.items?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  if (totalTickets === 0) return;

  try {
    const Event = mongoose.model('Event');

    if (this.status === 'confirmed') {
      // Payment just confirmed — add tickets to the sold count
      await Event.findByIdAndUpdate(this.eventId, {
        $inc: { totalTicketsSold: totalTickets },
      });
    } else if (
      (this.status === 'cancelled' || this.status === 'refunded') &&
      this._previousStatus === 'confirmed'
    ) {
      // Confirmed booking just cancelled/refunded — release inventory
      await Event.findByIdAndUpdate(this.eventId, {
        $inc: { totalTicketsSold: -totalTickets },
      });
    }
  } catch (err) {
    console.error(`[Booking.post-save] totalTicketsSold sync failed: ${err.message}`);
  }
});

// ── Virtuals ──────────────────────────────────────────────────────────────────

/** Total number of individual tickets (sum of all item quantities) */
bookingSchema.virtual('totalTickets').get(function () {
  return this.items?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
});

/** True when the booking total is zero (free event or 100% discount) */
bookingSchema.virtual('isFree').get(function () {
  return this.total === 0;
});

/** True when the booking is still pending and has not yet expired */
bookingSchema.virtual('isPendingActive').get(function () {
  if (this.status !== 'pending') return false;
  if (!this.expiresAt) return true;
  return this.expiresAt > new Date();
});

/** True when the booking expired without payment */
bookingSchema.virtual('isExpired').get(function () {
  return this.status === 'pending' && this.expiresAt && this.expiresAt <= new Date();
});

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;
