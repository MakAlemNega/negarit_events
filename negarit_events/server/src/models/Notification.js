/**
 * Notification.js — Notification Mongoose Model
 *
 * In-app notification records delivered to individual users.
 * Email delivery is handled separately by the email queue service —
 * this collection drives the in-app bell icon and notification feed only.
 *
 * ── Lifecycle ────────────────────────────────────────────────────────────────
 *  Created  → isRead: false, appears in unread count
 *  Opened   → isRead: true, readAt set
 *  Expired  → auto-deleted by MongoDB TTL index after 90 days
 *
 * ── Delivery channels ────────────────────────────────────────────────────────
 *  in-app  — always (this collection)
 *  email   — controlled by User.notificationPrefs; tracked by emailSent flag
 *  push    — controlled by User push token; tracked by pushDelivery sub-doc
 *
 * ── Relationships ─────────────────────────────────────────────────────────────
 *  Many-to-One → User  (userId — the recipient)
 *  Polymorphic → any collection via (refModel + refId)
 */

import mongoose from 'mongoose';

// ── Sub-schema: push notification delivery status ────────────────────────────

/**
 * pushDeliverySchema
 *
 * Tracks the delivery of a corresponding push notification.
 * Only populated when the user has a registered push token.
 *
 *  sent       — True when the push was dispatched to the provider.
 *  sentAt     — UTC timestamp of dispatch.
 *  delivered  — True when provider confirmed delivery to device.
 *  clicked    — True when the user tapped the push notification.
 *  clickedAt  — UTC timestamp of the tap.
 *  errorCode  — Provider error code if delivery failed.
 */
const pushDeliverySchema = new mongoose.Schema(
  {
    sent: { type: Boolean, default: false },
    sentAt: { type: Date, default: null },
    delivered: { type: Boolean, default: false },
    clicked: { type: Boolean, default: false },
    clickedAt: { type: Date, default: null },
    errorCode: { type: String, trim: true, default: null },
  },
  { _id: false }
);

// ── Main schema ───────────────────────────────────────────────────────────────

const notificationSchema = new mongoose.Schema(
  {
    // ── Recipient ──────────────────────────────────────────────────────────────

    /**
     * userId
     * The user who receives this notification.
     * Indexed — drives "load my notifications" and the unread count queries.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient user is required'],
      index: true,
    },

    // ── Type ───────────────────────────────────────────────────────────────────

    /**
     * type
     * Categorises the notification for filtering and icon selection.
     *
     *  booking_confirmed    — ticket purchase confirmed
     *  booking_cancelled    — booking was cancelled
     *  event_reminder       — event starting soon (48 h / 2 h before)
     *  event_cancelled      — organizer cancelled the event
     *  event_updated        — event details changed after booking
     *  review_reply         — organizer replied to user's review
     *  refund_processed     — refund landed in user's account
     *  new_follower         — someone followed the organizer account
     *  organizer_approved   — organizer application was approved
     *  organizer_rejected   — organizer application was rejected
     *  payout_sent          — organizer payout processed
     *  waitlist_available   — a ticket opened up for a waitlisted user
     *  system               — platform-wide announcement
     */
    type: {
      type: String,
      required: [true, 'Notification type is required'],
      enum: [
        'booking_confirmed',
        'booking_cancelled',
        'event_reminder',
        'event_cancelled',
        'event_updated',
        'review_reply',
        'refund_processed',
        'new_follower',
        'organizer_approved',
        'organizer_rejected',
        'payout_sent',
        'waitlist_available',
        'system',
      ],
      index: true,
    },

    // ── Display content ────────────────────────────────────────────────────────

    /**
     * title
     * Short heading shown in the notification bell dropdown.
     * Max 120 chars to fit on a single line.
     */
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [120, 'Title cannot exceed 120 characters'],
    },

    /**
     * message
     * Body text shown below the title in the notification feed.
     * Max 500 chars.
     */
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [500, 'Message cannot exceed 500 characters'],
    },

    /**
     * actionUrl
     * Optional relative URL for the "View" CTA button in the notification.
     * e.g. "/dashboard/tickets", "/events/jazz-night-2025"
     * Empty string when there is no actionable deep-link.
     */
    actionUrl: {
      type: String,
      trim: true,
      default: '',
    },

    // ── Priority ───────────────────────────────────────────────────────────────

    /**
     * priority
     * Controls display urgency and delivery behavior.
     *
     *  low     — informational; shown in feed but no push notification sent.
     *  normal  — standard; in-app + push if user has a token.
     *  high    — urgent; in-app + push with sound; e.g. event_cancelled.
     *
     * The notification service reads this field to decide whether to
     * dispatch a push notification and at what priority level.
     */
    priority: {
      type: String,
      enum: ['low', 'normal', 'high'],
      default: 'normal',
      index: true,
    },

    // ── Batch grouping ─────────────────────────────────────────────────────────

    /**
     * batchId
     * Groups related notifications so the UI can show "3 new bookings"
     * instead of 3 individual notification cards.
     * e.g. when an organizer's event receives 10 bookings in quick
     * succession, all 10 booking_confirmed notifications share a batchId.
     * Generated by the notification service when it detects multiple
     * similar notifications within a short window.
     * Null for ungrouped (most) notifications.
     */
    batchId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },

    /**
     * batchCount
     * Number of items represented by this batched notification.
     * 1 for ungrouped notifications.
     * e.g. "You received 5 new bookings" → batchCount: 5
     */
    batchCount: {
      type: Number,
      default: 1,
      min: 1,
    },

    // ── Polymorphic source reference ──────────────────────────────────────────

    /**
     * refModel / refId
     * Optional link to the source document that triggered this notification.
     * Use both fields together. refModel determines which collection to query.
     * e.g. { refModel: 'Booking', refId: ObjectId('...') }
     * Null when the notification is not tied to a specific document.
     */
    refModel: {
      type: String,
      enum: ['Event', 'Booking', 'Review', 'Payment', 'User', null],
      default: null,
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    /**
     * data
     * Arbitrary type-specific payload for rendering rich notification UI
     * without additional DB queries.
     * e.g. { eventTitle, eventCoverImageUrl, amount, currency, bookingRef }
     * Validated and set by the notification service, not at the schema level.
     */
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    // ── Read state ─────────────────────────────────────────────────────────────

    /**
     * isRead
     * False = unread (shown in the badge count).
     * Set to true when the user opens the notification feed or clicks the item.
     * Indexed — used in the unread-count query on every page load.
     */
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },

    /**
     * readAt
     * UTC timestamp when isRead was set to true.
     * Null until the notification is read.
     */
    readAt: {
      type: Date,
      default: null,
    },

    // ── Email delivery tracking ────────────────────────────────────────────────

    /**
     * emailSent
     * Whether the email queue service dispatched a corresponding email.
     * Prevents duplicate emails on notification re-creation or re-renders.
     */
    emailSent: { type: Boolean, default: false },
    emailSentAt: { type: Date, default: null },

    // ── Push notification delivery tracking ───────────────────────────────────

    /**
     * pushDelivery
     * Delivery status of the corresponding push notification.
     * See pushDeliverySchema for field documentation.
     * Only populated when the user has a registered push token.
     */
    pushDelivery: {
      type: pushDeliverySchema,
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

/** Notification feed — user's unread notifications, newest first */
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

/** Filter by type within a user's feed */
notificationSchema.index({ userId: 1, type: 1, createdAt: -1 });

/** Admin system notifications — by priority */
notificationSchema.index({ type: 1, priority: 1, createdAt: -1 });

/** Batch grouping — find all members of a batch */
notificationSchema.index({ batchId: 1 }, { sparse: true });

/**
 * TTL index — MongoDB automatically deletes notification documents
 * 90 days (7,776,000 seconds) after createdAt.
 * Keeps the collection from growing unbounded without a manual cleanup job.
 */
notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 7_776_000, name: 'notification_ttl' }
);

// ── Static methods ────────────────────────────────────────────────────────────

/**
 * markAllReadForUser
 *
 * Bulk-marks all unread notifications for a user as read.
 * Called when the user opens the notification panel.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<mongoose.UpdateWriteOpResult>}
 */
notificationSchema.statics.markAllReadForUser = async function (userId) {
  return this.updateMany(
    { userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
};

/**
 * unreadCount
 *
 * Returns the number of unread notifications for a user.
 * Used by the Navbar to show the bell badge.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<number>}
 */
notificationSchema.statics.unreadCount = async function (userId) {
  return this.countDocuments({ userId, isRead: false });
};

/**
 * createForUser
 *
 * Convenience factory that creates a notification document and returns it.
 * Centralises default-setting so callers pass only the relevant fields.
 *
 * @param {object} payload  — Fields matching notificationSchema
 * @returns {Promise<mongoose.Document>}
 */
notificationSchema.statics.createForUser = async function (payload) {
  return this.create(payload);
};

// ── Virtuals ──────────────────────────────────────────────────────────────────

/** True when the notification has a push delivery record */
notificationSchema.virtual('hasPushDelivery').get(function () {
  return this.pushDelivery !== null;
});

/** True when priority is 'high' — used to render urgent styling */
notificationSchema.virtual('isUrgent').get(function () {
  return this.priority === 'high';
});

/** True when this notification represents a batch of items */
notificationSchema.virtual('isBatched').get(function () {
  return this.batchCount > 1;
});

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
