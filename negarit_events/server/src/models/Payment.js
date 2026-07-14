/**
 * Payment.js — Payment Mongoose Model
 *
 * Financial audit trail for every payment attempt on the platform.
 * One Payment document per checkout attempt — a single booking can have
 * multiple Payment documents if the user's first card fails and they retry.
 *
 * ── Stripe integration ────────────────────────────────────────────────────────
 *  1. Checkout begins      → Payment doc created (status: 'pending'),
 *                            stripePaymentIntentId + clientSecret stored.
 *  2. Stripe webhook fires → Payment status updated to 'succeeded' / 'failed'.
 *  3. Booking.paymentId    → set to this document's _id on first success.
 *  4. Refund requested     → refundRecord pushed, Stripe refund created,
 *                            webhook updates refund status.
 *
 * ── Cross-collection hooks ────────────────────────────────────────────────────
 *  post-save: when status transitions to 'succeeded'
 *    → Booking.status set to 'confirmed'
 *  post-save: when status transitions to 'failed' or 'cancelled'
 *    → Booking.status set to 'cancelled' (if still pending)
 *
 * ── Relationships ─────────────────────────────────────────────────────────────
 *  Many-to-One → User    (userId)
 *  One-to-One  → Booking (bookingId)
 */

import mongoose from 'mongoose';

// ── Sub-schema: individual refund record ─────────────────────────────────────

/**
 * refundRecordSchema
 *
 * One entry per refund attempt. Multiple records are possible when a
 * partial refund is processed followed by a second partial refund.
 *
 *  stripeRefundId — Stripe re_xxxxx object ID. Empty for manual refunds.
 *  amount         — Amount refunded in cents.
 *  reason         — Reason enum consumed by Stripe API.
 *  status         — pending | succeeded | failed | cancelled
 *  initiatedBy    — User (customer or admin) who triggered the refund.
 *  note           — Internal admin note about the refund.
 *  processedAt    — UTC timestamp when Stripe confirmed the refund.
 */
const refundRecordSchema = new mongoose.Schema(
  {
    stripeRefundId: { type: String, trim: true, default: '' },
    amount: { type: Number, required: true, min: 0 },
    reason: {
      type: String,
      enum: ['duplicate', 'fraudulent', 'requested_by_customer', 'event_cancelled', 'other'],
      default: 'requested_by_customer',
    },
    status: {
      type: String,
      enum: ['pending', 'succeeded', 'failed', 'cancelled'],
      default: 'pending',
    },
    initiatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    note: { type: String, trim: true, default: '' },
    processedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

// ── Sub-schema: payout tracking ───────────────────────────────────────────────

/**
 * payoutTrackingSchema
 *
 * Tracks when and how the organizer's share was remitted.
 * The full Payout document lives in its own collection; this is a
 * lightweight reference + status snapshot stored on the Payment for
 * quick reconciliation without a second query.
 *
 *  payoutId     — Reference to the Payout document.
 *  status       — pending | processing | paid | failed
 *  scheduledAt  — When the payout is expected to be initiated.
 *  processedAt  — When the transfer actually landed.
 */
const payoutTrackingSchema = new mongoose.Schema(
  {
    payoutId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payout',
      default: null,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'paid', 'failed'],
      default: 'pending',
    },
    scheduledAt: { type: Date, default: null },
    processedAt: { type: Date, default: null },
  },
  { _id: false }
);

// ── Main schema ───────────────────────────────────────────────────────────────

const paymentSchema = new mongoose.Schema(
  {
    // ── Ownership ──────────────────────────────────────────────────────────────

    /**
     * userId
     * The customer who initiated the payment.
     * Indexed — drives the "payment history" query in the user dashboard.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },

    /**
     * bookingId
     * The booking this payment belongs to.
     * Indexed — fast lookup from Stripe webhook handler.
     */
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: [true, 'Booking reference is required'],
      index: true,
    },

    // ── Stripe identifiers ─────────────────────────────────────────────────────

    /**
     * stripePaymentIntentId
     * Stripe PaymentIntent ID: pi_xxxxx
     * Created when checkout begins. Used to confirm the charge.
     * Unique + sparse (null for free bookings which bypass Stripe).
     */
    stripePaymentIntentId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },

    /**
     * stripeChargeId
     * Stripe Charge ID: ch_xxxxx
     * Set after the payment succeeds. Used to issue refunds.
     */
    stripeChargeId: {
      type: String,
      trim: true,
      default: null,
    },

    /**
     * stripeCustomerId
     * Stripe Customer ID: cus_xxxxx
     * Stored to support saved payment methods for repeat purchases.
     */
    stripeCustomerId: {
      type: String,
      trim: true,
      default: null,
    },

    /**
     * clientSecret
     * Stripe PaymentIntent client_secret returned to the frontend.
     * Used by Stripe.js to confirm the payment on the client side.
     * select: false — NEVER returned in any API response.
     */
    clientSecret: {
      type: String,
      select: false,
      default: null,
    },

    // ── Financials ─────────────────────────────────────────────────────────────

    /**
     * amount
     * Total amount charged in cents.
     * Equals Booking.total at the time of payment.
     */
    amount: {
      type: Number,
      required: [true, 'Payment amount is required'],
      min: [0, 'Amount cannot be negative'],
    },

    /**
     * platformFee
     * The platform's cut in cents (STRIPE_PLATFORM_FEE_PERCENT × subtotal).
     * Retained by the platform after remitting to the organizer.
     */
    platformFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * organizerAmount
     * Amount remitted to the organizer in cents.
     * = amount − platformFee − stripeFee
     */
    organizerAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * stripeFee
     * Stripe's processing fee in cents (recorded for reconciliation).
     * Not deducted from organizerAmount here — the organizer absorbs
     * or passes on the fee depending on the platform's fee structure.
     */
    stripeFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * currency
     * ISO 4217 three-letter code.
     */
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
      match: [/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code'],
    },

    // ── Payment method ─────────────────────────────────────────────────────────

    /**
     * paymentMethod
     * How the customer paid.
     * 'free' is used when Booking.total === 0 (bypasses Stripe entirely).
     */
    paymentMethod: {
      type: String,
      enum: ['card', 'bank_transfer', 'wallet', 'free'],
      default: 'card',
    },

    /**
     * cardBrand / cardLast4
     * Masked card details for display on receipts ("Visa ending in 4242").
     * Never store full card numbers — Stripe handles PCI compliance.
     */
    cardBrand: { type: String, trim: true, default: '' },
    cardLast4: { type: String, trim: true, default: '' },

    // ── Status ─────────────────────────────────────────────────────────────────

    /**
     * status
     * Mirrors Stripe PaymentIntent statuses + platform-specific states.
     *
     *  pending            — PaymentIntent created, awaiting client confirmation
     *  processing         — Stripe processing (bank transfer / delayed methods)
     *  succeeded          — Stripe confirmed payment; triggers Booking confirmation
     *  failed             — Card declined or other Stripe error
     *  cancelled          — Booking cancelled before payment completed
     *  refunded           — Full refund processed
     *  partially_refunded — Partial refund processed
     */
    status: {
      type: String,
      enum: [
        'pending', 'processing', 'succeeded', 'failed',
        'cancelled', 'refunded', 'partially_refunded',
      ],
      default: 'pending',
      index: true,
    },

    /**
     * failureCode / failureMessage
     * Stripe error code and message when the payment fails.
     * Shown in the admin panel for support triage.
     */
    failureCode: { type: String, trim: true, default: null },
    failureMessage: { type: String, trim: true, default: null },

    // ── Refunds ────────────────────────────────────────────────────────────────

    /**
     * refunds
     * Array of individual refund records.
     * See refundRecordSchema for field documentation.
     */
    refunds: {
      type: [refundRecordSchema],
      default: [],
    },

    /**
     * totalRefunded
     * Running total of all succeeded refund amounts in cents.
     * Incremented when a refundRecord.status transitions to 'succeeded'.
     */
    totalRefunded: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ── Receipt ────────────────────────────────────────────────────────────────

    /**
     * receiptUrl
     * Stripe-hosted receipt URL returned in the charge object.
     * Included in the booking confirmation email as "View Receipt".
     * Empty until the charge succeeds.
     */
    receiptUrl: {
      type: String,
      trim: true,
      default: '',
    },

    // ── Payout ────────────────────────────────────────────────────────────────

    /**
     * payoutTracking
     * Lightweight snapshot of the payout status for this payment.
     * See payoutTrackingSchema for field documentation.
     */
    payoutTracking: {
      type: payoutTrackingSchema,
      default: () => ({ status: 'pending' }),
    },

    // ── Timestamps ────────────────────────────────────────────────────────────

    /** UTC timestamp when the charge was confirmed by Stripe */
    paidAt: { type: Date, default: null },

    /** UTC timestamp when the payment was cancelled */
    cancelledAt: { type: Date, default: null },

    /**
     * lastWebhookEvent
     * Raw Stripe webhook event payload stored for debugging and idempotency.
     * select: false — never returned in API responses.
     */
    lastWebhookEvent: {
      type: mongoose.Schema.Types.Mixed,
      select: false,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

/** Stripe webhook lookup — must be near-instant */
paymentSchema.index({ stripePaymentIntentId: 1 });

/** User payment history */
paymentSchema.index({ userId: 1, status: 1, createdAt: -1 });

/** Booking ↔ Payment join */
paymentSchema.index({ bookingId: 1 });

/** Admin payment list — newest first */
paymentSchema.index({ status: 1, createdAt: -1 });

/** Payout reconciliation */
paymentSchema.index({ 'payoutTracking.status': 1, 'payoutTracking.scheduledAt': 1 });

// ── Post-save hook: sync Booking status ──────────────────────────────────────

/**
 * When this payment's status becomes 'succeeded' → confirm the booking.
 * When it becomes 'failed' or 'cancelled' → cancel the pending booking.
 *
 * Uses a flag set in pre-save to avoid re-running on unrelated updates.
 */
paymentSchema.pre('save', function (next) {
  if (this.isModified('status')) {
    this._statusChanged = true;
    this._newStatus = this.status;
  }
  next();
});

paymentSchema.post('save', async function () {
  if (!this._statusChanged) return;

  try {
    const Booking = mongoose.model('Booking');

    if (this._newStatus === 'succeeded') {
      await Booking.findByIdAndUpdate(this.bookingId, {
        status: 'confirmed',
        paymentId: this._id,
        expiresAt: null, // clear the pending-timeout
      });
    } else if (this._newStatus === 'failed' || this._newStatus === 'cancelled') {
      // Only cancel the booking if it is still pending
      await Booking.findOneAndUpdate(
        { _id: this.bookingId, status: 'pending' },
        { status: 'cancelled' }
      );
    } else if (this._newStatus === 'refunded') {
      await Booking.findByIdAndUpdate(this.bookingId, { status: 'refunded' });
    } else if (this._newStatus === 'partially_refunded') {
      await Booking.findByIdAndUpdate(this.bookingId, { status: 'partially_refunded' });
    }
  } catch (err) {
    console.error(`[Payment.post-save] Booking sync failed: ${err.message}`);
  }
});

// ── Virtuals ──────────────────────────────────────────────────────────────────

/** Net amount after all refunds, in cents */
paymentSchema.virtual('netAmount').get(function () {
  return Math.max(0, this.amount - this.totalRefunded);
});

/** True when the full amount has been refunded */
paymentSchema.virtual('isFullyRefunded').get(function () {
  return this.totalRefunded >= this.amount;
});

/** Refund percentage (0–100) */
paymentSchema.virtual('refundPercent').get(function () {
  if (this.amount === 0) return 0;
  return Math.min(100, Math.round((this.totalRefunded / this.amount) * 100));
});

const Payment = mongoose.model('Payment', paymentSchema);

export default Payment;
