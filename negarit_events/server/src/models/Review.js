/**
 * Review.js — Review Mongoose Model
 *
 * Post-event reviews written by verified attendees.
 *
 * ── Access rules ──────────────────────────────────────────────────────────────
 *  - Only users with a confirmed or completed Booking for the event can post.
 *  - One review per user per event (compound unique index at DB level).
 *  - Organizers can post a single public reply to any review on their event.
 *  - Admins can soft-hide reviews that violate policy (isHidden = true).
 *
 * ── Cross-collection hooks ────────────────────────────────────────────────────
 *  post-save   → Event.recalculateRating(eventId)
 *  post-remove → Event.recalculateRating(eventId)
 *  Both recompute Event.averageRating, Event.reviewCount, and
 *  Event.ratingBreakdown from a fresh aggregation on the Review collection.
 *
 * ── Relationships ─────────────────────────────────────────────────────────────
 *  Many-to-One → User    (userId)   — the reviewer
 *  Many-to-One → Event   (eventId)
 *  Many-to-One → Booking (bookingId) — proof of attendance
 */

import mongoose from 'mongoose';

// ── Sub-schema: organizer reply ───────────────────────────────────────────────

/**
 * organizerReplySchema
 *
 * A single public response from the event organizer.
 * Only one reply per review is allowed (embedded sub-doc, not an array).
 *
 *  text      — The reply body. Min 10, max 2000 chars.
 *  createdAt — UTC timestamp when the reply was first posted.
 *  updatedAt — UTC timestamp of the last edit, null until first edit.
 */
const organizerReplySchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: [true, 'Reply text is required'],
      trim: true,
      minlength: [10, 'Reply must be at least 10 characters'],
      maxlength: [2000, 'Reply cannot exceed 2,000 characters'],
    },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

// ── Sub-schema: review image ──────────────────────────────────────────────────

/**
 * reviewImageSchema
 *
 * An image attached to a review by the reviewer.
 * e.g. a photo taken at the event.
 *
 *  url      — HTTPS Cloudinary delivery URL.
 *  publicId — Cloudinary asset ID needed for deletion.
 *  caption  — Optional caption shown below the image.
 */
const reviewImageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    publicId: { type: String, required: true, trim: true },
    caption: { type: String, trim: true, default: '' },
  },
  { _id: true }
);

// ── Main schema ───────────────────────────────────────────────────────────────

const reviewSchema = new mongoose.Schema(
  {
    // ── Ownership ──────────────────────────────────────────────────────────────

    /**
     * userId
     * The user who wrote this review.
     * Combined with eventId in a unique index to enforce one review per user
     * per event at the database level — not just in application code.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },

    /**
     * eventId
     * The event being reviewed.
     * Indexed — drives the public review list query on the event detail page.
     */
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: [true, 'Event reference is required'],
      index: true,
    },

    /**
     * bookingId
     * Proof of attendance. The controller verifies that this booking:
     *  1. belongs to userId
     *  2. is for eventId
     *  3. has status 'confirmed' or 'completed'
     * Stored here so the association is auditable even if the booking
     * document is later archived or deleted.
     */
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: [true, 'Booking reference is required'],
    },

    // ── Content ────────────────────────────────────────────────────────────────

    /**
     * rating
     * Integer 1–5 star rating.
     * Used by Event.recalculateRating() to update the event's average.
     * Required — a review without a rating is not meaningful.
     */
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be at least 1'],
      max: [5, 'Rating cannot exceed 5'],
    },

    /**
     * title
     * Optional short headline for the review.
     * e.g. "Best concert I've been to this year!"
     * Max 120 chars to fit in the review card without truncation.
     */
    title: {
      type: String,
      trim: true,
      maxlength: [120, 'Review title cannot exceed 120 characters'],
      default: '',
    },

    /**
     * body
     * Full review text. Min 10 chars to prevent trivially short reviews.
     * Max 3000 chars to keep reviews readable.
     */
    body: {
      type: String,
      required: [true, 'Review body is required'],
      trim: true,
      minlength: [10, 'Review must be at least 10 characters'],
      maxlength: [3000, 'Review cannot exceed 3,000 characters'],
    },

    /**
     * images
     * Up to 5 photos attached to the review.
     * Uploaded to Cloudinary; stored as reviewImageSchema sub-docs.
     * Shown in a horizontal scroll strip on the review card.
     */
    images: {
      type: [reviewImageSchema],
      default: [],
      validate: {
        validator: (v) => v.length <= 5,
        message: 'Maximum 5 images per review',
      },
    },

    // ── Organizer response ─────────────────────────────────────────────────────

    /**
     * organizerReply
     * The organizer's single public response to this review.
     * Null until the organizer posts a reply.
     * Displayed below the review body on the event detail page.
     */
    organizerReply: {
      type: organizerReplySchema,
      default: null,
    },

    // ── Helpfulness votes ──────────────────────────────────────────────────────

    /**
     * helpfulVotes
     * Array of userIds who marked this review as helpful.
     * Using an array (not a counter) serves two purposes:
     *  1. The length gives the helpful count without a separate field.
     *  2. Membership check prevents a user from voting more than once
     *     ($addToSet in the controller ensures no duplicates).
     */
    helpfulVotes: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'User',
      default: [],
    },

    // ── Moderation ─────────────────────────────────────────────────────────────

    /**
     * isHidden
     * Soft-hide flag set by admins when a review violates policy.
     * Hidden reviews are excluded from public listing queries and from
     * Event.recalculateRating() (so they don't skew the average).
     * Indexed — used in the public review list query.
     */
    isHidden: {
      type: Boolean,
      default: false,
      index: true,
    },

    /**
     * hiddenReason
     * Admin note explaining why the review was hidden.
     * Shown in the admin moderation panel.
     */
    hiddenReason: {
      type: String,
      trim: true,
      default: '',
    },

    /**
     * hiddenBy / hiddenAt
     * Audit trail — which admin hid the review and when.
     */
    hiddenBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    hiddenAt: {
      type: Date,
      default: null,
    },

    /**
     * flagCount
     * Number of users who reported this review as inappropriate.
     * Incremented when a user clicks "Report".
     * Reviews with flagCount >= 3 appear in the admin moderation queue.
     */
    flagCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /**
     * flaggedBy
     * Array of userIds who flagged the review.
     * Prevents the same user from flagging more than once ($addToSet).
     */
    flaggedBy: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'User',
      default: [],
    },

    /**
     * isVerifiedPurchase
     * True — set automatically when the review is created, indicating the
     * reviewer had a confirmed booking. Shown as a "Verified attendee" badge.
     * Always true in practice (the controller enforces this), but storing it
     * means the badge can be displayed without a JOIN on Booking.
     */
    isVerifiedPurchase: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

/** One review per user per event — enforced at DB level */
reviewSchema.index({ userId: 1, eventId: 1 }, { unique: true });

/** Public review list: visible reviews for an event, newest first */
reviewSchema.index({ eventId: 1, isHidden: 1, createdAt: -1 });

/** User's review history */
reviewSchema.index({ userId: 1, createdAt: -1 });

/** Rating distribution sort */
reviewSchema.index({ eventId: 1, rating: 1 });

/** Admin moderation queue: most-flagged first */
reviewSchema.index({ flagCount: -1, isHidden: 1 });

// ── Post-save hook: recalculate Event rating ─────────────────────────────────

/**
 * After any review is saved (new review, rating change, hide/unhide),
 * recompute the event's average rating, review count, and breakdown.
 * Uses the static method defined on the Event model.
 */
reviewSchema.post('save', async function () {
  try {
    const Event = mongoose.model('Event');
    await Event.recalculateRating(this.eventId);
  } catch (err) {
    console.error(`[Review.post-save] recalculateRating failed: ${err.message}`);
  }
});

/**
 * After a review is deleted, recompute event rating to remove it from the average.
 */
reviewSchema.post('findOneAndDelete', async function (doc) {
  if (!doc) return;
  try {
    const Event = mongoose.model('Event');
    await Event.recalculateRating(doc.eventId);
  } catch (err) {
    console.error(`[Review.post-delete] recalculateRating failed: ${err.message}`);
  }
});

// ── Virtuals ──────────────────────────────────────────────────────────────────

/** Number of helpful votes */
reviewSchema.virtual('helpfulCount').get(function () {
  return this.helpfulVotes?.length ?? 0;
});

/** True when the organizer has replied */
reviewSchema.virtual('hasOrganizerReply').get(function () {
  return this.organizerReply !== null && this.organizerReply !== undefined;
});

/** True when this review has attached photos */
reviewSchema.virtual('hasImages').get(function () {
  return this.images?.length > 0;
});

/** True when the review has been flagged by 3+ users (admin attention needed) */
reviewSchema.virtual('needsModeration').get(function () {
  return this.flagCount >= 3 && !this.isHidden;
});

const Review = mongoose.model('Review', reviewSchema);

export default Review;
