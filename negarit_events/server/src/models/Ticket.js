/**
 * Ticket.js — Ticket Tier Mongoose Model
 *
 * Represents one purchasable ticket tier within a single event.
 * One event can have multiple tiers: General Admission, VIP, Early Bird, etc.
 *
 * ── Inventory control ────────────────────────────────────────────────────────
 *  `sold` is incremented atomically via findOneAndUpdate + $inc on booking
 *  confirmation, never via document.save(), to prevent race conditions when
 *  two users purchase the last seat simultaneously.
 *
 * ── Cross-collection hooks ────────────────────────────────────────────────────
 *  post-save   → Event.updatePriceSummary(eventId)
 *  post-remove → Event.updatePriceSummary(eventId)
 *  Both keep Event.ticketPriceSummary in sync without the listing page
 *  needing a JOIN on the Ticket collection.
 *
 * ── Relationships ─────────────────────────────────────────────────────────────
 *  Many-to-One → Event   (eventId)
 *  One-to-Many → Booking (ticketTierId on BookingItem sub-doc)
 */

import mongoose from 'mongoose';

// ── Sub-schema: cumulative sales stats ───────────────────────────────────────

/**
 * salesStatsSchema
 *
 * Denormalized counters updated by the Booking service.
 * Avoids aggregation queries when the organizer views tier-level analytics.
 *
 *  totalRevenue  — Sum of (unitPrice × quantity) for all confirmed bookings,
 *                  in cents. Does not include refunded amounts.
 *  totalRefunded — Total amount refunded for this tier, in cents.
 *  peakSaleDate  — Date when the most tickets were sold in a single day.
 *                  Null until at least one booking is confirmed.
 */
const salesStatsSchema = new mongoose.Schema(
  {
    totalRevenue: { type: Number, default: 0, min: 0 },
    totalRefunded: { type: Number, default: 0, min: 0 },
    peakSaleDate: { type: Date, default: null },
  },
  { _id: false }
);

// ── Main schema ───────────────────────────────────────────────────────────────

const ticketSchema = new mongoose.Schema(
  {
    // ── Ownership ─────────────────────────────────────────────────────────────

    /**
     * eventId
     * The event this tier belongs to.
     * Indexed — the primary lookup key for "load all tiers for an event".
     */
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: [true, 'Event reference is required'],
      index: true,
    },

    // ── Identity ──────────────────────────────────────────────────────────────

    /**
     * name
     * Display label for the tier shown on the purchase UI and ticket PDF.
     * e.g. "General Admission", "VIP", "Early Bird", "Student"
     */
    name: {
      type: String,
      required: [true, 'Ticket tier name is required'],
      trim: true,
      minlength: [2, 'Tier name must be at least 2 characters'],
      maxlength: [80, 'Tier name cannot exceed 80 characters'],
    },

    /**
     * description
     * Additional context about what the tier includes.
     * Shown as a tooltip or expandable section on the purchase form.
     */
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },

    // ── Pricing ───────────────────────────────────────────────────────────────

    /**
     * price
     * Ticket price in the smallest currency unit (cents).
     * 0 = free tier. e.g. $12.50 → 1250
     * Storing as an integer avoids floating-point rounding errors
     * that could cause reconciliation mismatches with Stripe.
     */
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [0, 'Price cannot be negative'],
      default: 0,
    },

    /**
     * currency
     * ISO 4217 three-letter currency code.
     * All tiers on an event must share the same currency (validated in
     * the event service before saving a new tier).
     */
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
      match: [/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code'],
    },

    // ── Inventory ─────────────────────────────────────────────────────────────

    /**
     * capacity
     * Maximum number of tickets that can be sold for this tier.
     * Must be at least 1 — zero-capacity tiers are not meaningful.
     */
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: [1, 'Capacity must be at least 1'],
    },

    /**
     * sold
     * Running count of confirmed ticket sales for this tier.
     * Incremented atomically via $inc on booking confirmation.
     * Decremented via $inc on confirmed refund (not on cancellation
     * of a pending booking — those were never counted).
     */
    sold: {
      type: Number,
      default: 0,
      min: [0, 'Sold count cannot be negative'],
    },

    /**
     * waitlistCount
     * Number of users currently on the waitlist for this tier.
     * Incremented when a user joins the waitlist (capacity full).
     * Decremented when a waitlist slot is offered and accepted/expired.
     * Shown on the tier card as "X people waiting" to create urgency.
     */
    waitlistCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ── Availability window ───────────────────────────────────────────────────

    /**
     * availableFrom
     * UTC datetime when this tier goes on sale.
     * Null = available immediately when the event publishes.
     * Used for "Early Bird" tiers that expire after a date.
     */
    availableFrom: {
      type: Date,
      default: null,
    },

    /**
     * availableUntil
     * UTC datetime when this tier stops being purchasable.
     * Null = available until the event starts.
     * Must be after availableFrom (validated in pre-save hook).
     */
    availableUntil: {
      type: Date,
      default: null,
    },

    // ── Purchase limits ───────────────────────────────────────────────────────

    /**
     * minPerOrder
     * Minimum tickets that must be purchased in a single order.
     * Default 1 (buy at least one). Set to 2+ for "pairs only" tiers.
     */
    minPerOrder: {
      type: Number,
      default: 1,
      min: [1, 'Minimum per order must be at least 1'],
    },

    /**
     * maxPerOrder
     * Maximum tickets allowed in a single order.
     * Prevents bulk buyers from clearing inventory.
     * Must be >= minPerOrder (validated in pre-save hook).
     */
    maxPerOrder: {
      type: Number,
      default: 10,
      min: [1, 'Maximum per order must be at least 1'],
      max: [100, 'Maximum per order cannot exceed 100'],
    },

    // ── Refund policy ─────────────────────────────────────────────────────────

    /**
     * isRefundable
     * Whether the organizer permits refunds for this tier.
     * Non-refundable tiers (e.g. "Final Sale") still allow
     * event-cancellation refunds triggered by the platform.
     */
    isRefundable: {
      type: Boolean,
      default: true,
    },

    /**
     * refundDeadlineHours
     * Hours before event start after which refunds are no longer accepted.
     * 0 = refundable right up to the moment the event starts.
     * 48 = must request refund at least 2 days in advance (default).
     * Only meaningful when isRefundable is true.
     */
    refundDeadlineHours: {
      type: Number,
      default: 48,
      min: [0, 'Refund deadline cannot be negative'],
    },

    // ── Visibility & ordering ─────────────────────────────────────────────────

    /**
     * isActive
     * Organizers can temporarily hide a tier without deleting it.
     * Hidden tiers are not shown on the purchase form but remain
     * visible in the organizer's tier management UI.
     */
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    /**
     * sortOrder
     * Display position in the tier list on the event detail page.
     * Lower number appears first. Default 0 — set explicitly when
     * order matters (e.g. General=0, VIP=1, Table=2).
     */
    sortOrder: {
      type: Number,
      default: 0,
    },

    // ── Perks ─────────────────────────────────────────────────────────────────

    /**
     * perks
     * Short bullet-point descriptions of what this tier includes.
     * e.g. ["Priority entry", "Complimentary drink", "Meet & greet"]
     * Displayed as a checklist on the purchase form.
     * Max 10 items; each item max 100 chars.
     */
    perks: {
      type: [String],
      default: [],
      validate: {
        validator: (v) => v.length <= 10,
        message: 'Maximum 10 perks per tier',
      },
    },

    // ── Analytics ─────────────────────────────────────────────────────────────

    /**
     * salesStats
     * Denormalized revenue and refund totals for organizer analytics.
     * See salesStatsSchema for field documentation.
     * Updated by the Booking/Payment service, not inline here.
     */
    salesStats: {
      type: salesStatsSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

/** Load all active tiers for an event in display order */
ticketSchema.index({ eventId: 1, isActive: 1, sortOrder: 1 });

/** Price-range filter on listing page (via Event.ticketPriceSummary, not direct) */
ticketSchema.index({ eventId: 1, price: 1 });

/** Waitlist management job: find tiers with waitlisted users */
ticketSchema.index({ waitlistCount: 1 }, { sparse: true });

// ── Pre-save validation ───────────────────────────────────────────────────────

ticketSchema.pre('save', function (next) {
  if (this.availableFrom && this.availableUntil) {
    if (this.availableUntil <= this.availableFrom) {
      return next(new Error('availableUntil must be after availableFrom'));
    }
  }
  if (this.minPerOrder > this.maxPerOrder) {
    return next(new Error('minPerOrder cannot exceed maxPerOrder'));
  }
  next();
});

// ── Post-save hook: keep Event.ticketPriceSummary in sync ────────────────────

/**
 * After any tier is saved, recompute the price summary on the parent event.
 * Uses lazy import to avoid circular dependency: Ticket → Event → Ticket.
 */
ticketSchema.post('save', async function () {
  try {
    const Event = mongoose.model('Event');
    await Event.updatePriceSummary(this.eventId);
  } catch (err) {
    // Log but do not crash — price summary is denormalized (not authoritative)
    console.error(`[Ticket.post-save] updatePriceSummary failed: ${err.message}`);
  }
});

/**
 * After a tier is deleted, recompute the price summary on the parent event.
 * `this` in a post-remove hook is the deleted document.
 */
ticketSchema.post('findOneAndDelete', async function (doc) {
  if (!doc) return;
  try {
    const Event = mongoose.model('Event');
    await Event.updatePriceSummary(doc.eventId);
  } catch (err) {
    console.error(`[Ticket.post-delete] updatePriceSummary failed: ${err.message}`);
  }
});

// ── Virtuals ──────────────────────────────────────────────────────────────────

/** Tickets still available for purchase */
ticketSchema.virtual('remaining').get(function () {
  return Math.max(0, this.capacity - this.sold);
});

/** True when all capacity is sold */
ticketSchema.virtual('isSoldOut').get(function () {
  return this.sold >= this.capacity;
});

/** Percentage of capacity sold — used for the progress bar */
ticketSchema.virtual('soldPercent').get(function () {
  if (this.capacity === 0) return 0;
  return Math.min(100, Math.round((this.sold / this.capacity) * 100));
});

/** Price in major currency unit for display (cents → dollars) */
ticketSchema.virtual('priceInMajorUnit').get(function () {
  return this.price / 100;
});

/** True when this tier is currently within its sale window and not sold out */
ticketSchema.virtual('isOnSale').get(function () {
  const now = new Date();
  const afterStart = !this.availableFrom || now >= this.availableFrom;
  const beforeEnd = !this.availableUntil || now <= this.availableUntil;
  return this.isActive && afterStart && beforeEnd && !this.isSoldOut;
});

/** Net revenue after refunds, in cents */
ticketSchema.virtual('netRevenue').get(function () {
  return Math.max(0, (this.salesStats?.totalRevenue ?? 0) - (this.salesStats?.totalRefunded ?? 0));
});

const Ticket = mongoose.model('Ticket', ticketSchema);

export default Ticket;
