/**
 * Favorite.js — Favorite (Bookmark) Mongoose Model
 *
 * Tracks which events a user has saved/bookmarked.
 *
 * ── Why a separate collection (not an array on User) ─────────────────────────
 *  - User documents stay lean regardless of how many events are saved.
 *  - "Who bookmarked this event?" queries are efficient with an index.
 *  - createdAt per bookmark is preserved (array on User loses this).
 *  - Personal notes and reminders per bookmark require their own document.
 *
 * ── Cross-collection hooks ────────────────────────────────────────────────────
 *  post-save   → Event.bookmarkCount incremented via $inc
 *  post-remove → Event.bookmarkCount decremented via $inc
 *  Both keep the denormalized counter on Event accurate without querying
 *  the Favorite collection on every event card render.
 *
 * ── Relationships ─────────────────────────────────────────────────────────────
 *  Many-to-One → User  (userId)
 *  Many-to-One → Event (eventId)
 */

import mongoose from 'mongoose';

const favoriteSchema = new mongoose.Schema(
  {
    // ── Ownership ──────────────────────────────────────────────────────────────

    /**
     * userId
     * The user who saved this event.
     * Part of the compound unique index that prevents duplicate bookmarks.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },

    /**
     * eventId
     * The event that was bookmarked.
     * Indexed — drives "who saved this event?" analytics and notification blasts.
     */
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: [true, 'Event reference is required'],
      index: true,
    },

    // ── Personal notes ─────────────────────────────────────────────────────────

    /**
     * note
     * Optional freeform note the user attaches to the saved event.
     * Visible only to the user — never shown publicly.
     * e.g. "Going with Sarah", "Check early-bird prices in January"
     */
    note: {
      type: String,
      trim: true,
      maxlength: [200, 'Note cannot exceed 200 characters'],
      default: '',
    },

    // ── Personal reminder ──────────────────────────────────────────────────────

    /**
     * reminderAt
     * Optional UTC datetime for a personal reminder notification.
     * When set, the background reminder job creates a Notification
     * of type 'event_reminder' for this user at this time.
     * Null = no personal reminder (event-level reminders from the
     * notification service still apply).
     */
    reminderAt: {
      type: Date,
      default: null,
    },

    /**
     * reminderSent
     * Set to true after the reminder Notification has been created.
     * Prevents the background job from sending duplicate reminders.
     */
    reminderSent: {
      type: Boolean,
      default: false,
    },

    // ── Event metadata snapshot ────────────────────────────────────────────────

    /**
     * eventSnapshot
     * A lightweight snapshot of the event at the time of bookmarking.
     * Enables the bookmarks page to render without populating the
     * full Event document — important for performance when a user
     * has many bookmarks.
     *
     *  title         — Event title at time of bookmark.
     *  coverImageUrl — Cover image URL at time of bookmark.
     *  startDateTime — Start datetime at time of bookmark.
     *  status        — Event status at time of bookmark.
     *
     * These values may drift from the live event — the bookmarks page
     * should re-fetch and refresh snapshots periodically.
     */
    eventSnapshot: {
      title: { type: String, default: '' },
      coverImageUrl: { type: String, default: '' },
      startDateTime: { type: Date, default: null },
      status: {
        type: String,
        enum: ['draft', 'published', 'cancelled', 'completed', ''],
        default: '',
      },
    },
  },
  {
    /**
     * timestamps: true adds:
     *  createdAt — when the user bookmarked the event (the "saved on" date)
     *  updatedAt — updated when the user edits their note or reminder
     */
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

/** Core uniqueness constraint: one bookmark per user per event */
favoriteSchema.index({ userId: 1, eventId: 1 }, { unique: true });

/** User's bookmarks list — newest saved events first */
favoriteSchema.index({ userId: 1, createdAt: -1 });

/** Analytics: who bookmarked this event? */
favoriteSchema.index({ eventId: 1, createdAt: -1 });

/** Background reminder job: find unsent reminders that are due */
favoriteSchema.index(
  { reminderAt: 1, reminderSent: 1 },
  { sparse: true, name: 'reminder_job_idx' }
);

// ── Post-save hook: increment Event.bookmarkCount ─────────────────────────────

/**
 * When a new Favorite is created, increment the event's bookmark counter.
 * Only fires on insert (isNew check) to avoid double-counting on updates.
 */
favoriteSchema.post('save', async function () {
  if (!this.isNew) return;
  try {
    const Event = mongoose.model('Event');
    await Event.findByIdAndUpdate(this.eventId, {
      $inc: { bookmarkCount: 1 },
    });
  } catch (err) {
    console.error(`[Favorite.post-save] bookmarkCount increment failed: ${err.message}`);
  }
});

/**
 * When a Favorite is deleted (user un-bookmarks an event),
 * decrement the event's bookmark counter.
 * Uses findOneAndDelete hook so `doc` is the deleted document.
 */
favoriteSchema.post('findOneAndDelete', async function (doc) {
  if (!doc) return;
  try {
    const Event = mongoose.model('Event');
    await Event.findByIdAndUpdate(doc.eventId, {
      $inc: { bookmarkCount: -1 },
    });
  } catch (err) {
    console.error(`[Favorite.post-delete] bookmarkCount decrement failed: ${err.message}`);
  }
});

// ── Virtuals ──────────────────────────────────────────────────────────────────

/**
 * hasNote
 * True when the user has written a personal note for this bookmark.
 * Used to show the note icon in the bookmarks list.
 */
favoriteSchema.virtual('hasNote').get(function () {
  return this.note.length > 0;
});

/**
 * hasReminder
 * True when a personal reminder has been set and not yet sent.
 */
favoriteSchema.virtual('hasReminder').get(function () {
  return this.reminderAt !== null && !this.reminderSent;
});

/**
 * isEventCancelled
 * Quick check from the snapshot — warns the user their saved event
 * was cancelled without needing to query the Event collection.
 */
favoriteSchema.virtual('isEventCancelled').get(function () {
  return this.eventSnapshot?.status === 'cancelled';
});

const Favorite = mongoose.model('Favorite', favoriteSchema);

export default Favorite;
