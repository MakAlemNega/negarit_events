/**
 * User.js — User Mongoose Model
 *
 * The central identity document for every person on the platform.
 *
 * ── Roles ────────────────────────────────────────────────────────────────────
 *  'user'       Default role. Can browse, bookmark, book tickets, review.
 *  'organizer'  Elevated role. Can create and manage events, view analytics,
 *               receive payouts. Granted by an admin after reviewing an
 *               OrganizerApplication.
 *  'admin'      Platform staff. Full access. Assigned manually via DB seeder
 *               or migration — never via the API.
 *
 * ── Relationships ────────────────────────────────────────────────────────────
 *  One-to-One  → OrganizerProfile  (organizerProfile ref; only set when role === 'organizer')
 *  One-to-Many → Booking           (userId on Booking documents)
 *  One-to-Many → Review            (userId on Review documents)
 *  One-to-Many → Notification      (userId on Notification documents)
 *  One-to-Many → Favorite          (userId on Favorite documents)
 *
 * ── Security notes ───────────────────────────────────────────────────────────
 *  - passwordHash  is excluded from all query results by default (select: false).
 *  - refreshTokens is excluded from all query results by default (select: false).
 *  - All token fields (reset, verify) are excluded by default.
 *  - The pre-save hook hashes plain-text passwords with bcrypt (cost 12).
 *  - passwordChangedAt lets protect() reject JWTs issued before a password change.
 */

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

// ─────────────────────────────────────────────────────────────────────────────
// Sub-schemas (no _id needed — embedded documents, not references)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * avatar / coverImage sub-schema
 *
 * Stores both the CDN delivery URL and the Cloudinary public_id.
 * The public_id is needed to issue delete requests when the user
 * uploads a replacement image — without it we would leak orphaned assets.
 */
const imageSchema = new mongoose.Schema(
  {
    /**
     * Full HTTPS URL returned by Cloudinary after upload.
     * Empty string means no image has been uploaded yet.
     */
    url: { type: String, trim: true, default: '' },

    /**
     * Cloudinary public_id (e.g. "negarit/users/avatars/john-doe-1720000000000").
     * Required for programmatic deletion via cloudinary.uploader.destroy().
     */
    publicId: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

/**
 * socialLinks sub-schema
 *
 * Flat map of optional profile links. Stored as a sub-document so the
 * whole block can be replaced in one update operation and never causes
 * a sparse array issue.
 */
const socialLinksSchema = new mongoose.Schema(
  {
    /** Personal or business website URL. */
    website: { type: String, trim: true, default: '' },

    /** Twitter / X profile URL or handle. */
    twitter: { type: String, trim: true, default: '' },

    /** Instagram profile URL or handle. */
    instagram: { type: String, trim: true, default: '' },

    /** Facebook profile URL or page. */
    facebook: { type: String, trim: true, default: '' },

    /** LinkedIn profile URL. */
    linkedin: { type: String, trim: true, default: '' },

    /** YouTube channel URL — relevant for organizers who post event recaps. */
    youtube: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

/**
 * notificationPrefs sub-schema
 *
 * Per-user toggle for each email notification category.
 * Checked by email.service.js before queuing any send.
 * Defaults to all-on so new users don't miss important transactional emails.
 */
const notificationPrefsSchema = new mongoose.Schema(
  {
    /** Booking confirmation and ticket delivery emails. */
    emailOnBooking: { type: Boolean, default: true },

    /** Event reminder emails sent 48 h and 2 h before the event starts. */
    emailOnReminder: { type: Boolean, default: true },

    /** Cancellation notices when an organizer cancels an event. */
    emailOnCancellation: { type: Boolean, default: true },

    /** Payout processed and payout failed emails (organizers only). */
    emailOnPayout: { type: Boolean, default: true },

    /** "Someone followed you" emails (organizers only). */
    emailOnNewFollower: { type: Boolean, default: false },

    /** Marketing and promotional emails — off by default (CAN-SPAM compliance). */
    emailOnMarketing: { type: Boolean, default: false },
  },
  { _id: false }
);

/**
 * organizerVerification sub-schema
 *
 * Tracks the lifecycle of an organizer upgrade request.
 * Kept inline on the User document so a single DB query returns the full
 * auth context without a separate OrganizerApplication lookup during login.
 *
 * Status transitions:
 *   none → pending  (user submits application via POST /organizer/apply)
 *   pending → approved  (admin approves → role is set to 'organizer')
 *   pending → rejected  (admin rejects → role stays 'user')
 *   approved → suspended (admin action — role reset to 'user')
 */
const organizerVerificationSchema = new mongoose.Schema(
  {
    /**
     * Current verification status.
     *  'none'      — user has not applied.
     *  'pending'   — application submitted, awaiting admin review.
     *  'approved'  — admin approved; user.role is set to 'organizer'.
     *  'rejected'  — admin rejected the application.
     *  'suspended' — was approved but later suspended by admin.
     */
    status: {
      type: String,
      enum: ['none', 'pending', 'approved', 'rejected', 'suspended'],
      default: 'none',
    },

    /**
     * The ObjectId of the OrganizerApplication document submitted by the user.
     * Null until the user applies.
     */
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OrganizerApplication',
      default: null,
    },

    /**
     * Admin who reviewed the application (for audit trail).
     */
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    /**
     * ISO date when the admin approved or rejected the application.
     */
    reviewedAt: { type: Date, default: null },

    /**
     * Reason provided by the admin when rejecting or suspending.
     * Displayed to the user in the dashboard.
     */
    rejectionReason: { type: String, trim: true, default: '' },

    /**
     * ISO date when the suspension expires.
     * Null means the suspension is indefinite.
     */
    suspendedUntil: { type: Date, default: null },
  },
  { _id: false }
);

// ─────────────────────────────────────────────────────────────────────────────
// Main schema
// ─────────────────────────────────────────────────────────────────────────────

const userSchema = new mongoose.Schema(
  {
    // ── Core identity ─────────────────────────────────────────────────────────

    /**
     * Full display name.
     * Shown on tickets, reviews, and the organizer public profile.
     * Stripped of leading/trailing whitespace; internal spaces collapsed
     * by the auth validator before reaching the model.
     */
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },

    /**
     * Primary contact and login email.
     * Lowercased before save to prevent case-sensitive duplicates
     * (e.g. "Alice@example.com" and "alice@example.com" are the same account).
     * Unique index enforced at DB level.
     */
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        'Please provide a valid email address',
      ],
    },

    /**
     * bcrypt hash of the user's password (cost factor 12).
     * Null for OAuth-only accounts (they have no local password).
     * select: false → never returned in query results unless explicitly
     * requested with .select('+passwordHash').
     * Set/updated via the pre-save hook — never store plaintext here.
     */
    passwordHash: {
      type: String,
      select: false,
      default: null,
    },

    /**
     * Optional phone number in E.164 format (e.g. "+251911234567").
     * Used for organizer contact info and ticket SMS reminders (future).
     * Not required — many users will not provide this.
     */
    phone: {
      type: String,
      trim: true,
      match: [
        /^\+?[1-9]\d{6,14}$/,
        'Phone must be a valid E.164 number (e.g. +251911234567)',
      ],
      default: null,
    },

    // ── Profile images ────────────────────────────────────────────────────────

    /**
     * Square profile picture (400×400 px, Cloudinary-transformed on upload).
     * url      — HTTPS delivery URL
     * publicId — Cloudinary asset ID needed for deletion/replacement
     * The avatarUrl virtual provides a fallback to UI Avatars when empty.
     */
    avatar: {
      type: imageSchema,
      default: () => ({ url: '', publicId: '' }),
    },

    /**
     * Wide banner/cover image shown on the organizer public profile page.
     * (1280×360 px recommended; Cloudinary transformation applied on upload.)
     * Only meaningful for organizers but stored on User for a flat schema.
     */
    coverImage: {
      type: imageSchema,
      default: () => ({ url: '', publicId: '' }),
    },

    // ── Role & account status ─────────────────────────────────────────────────

    /**
     * Platform role — controls what the account can do.
     *  'user'       default; can browse, book, review
     *  'organizer'  can create events, manage attendees, receive payouts
     *  'admin'      full platform access; assigned manually only
     */
    role: {
      type: String,
      enum: {
        values: ['user', 'organizer', 'admin'],
        message: 'Role must be one of: user, organizer, admin',
      },
      default: 'user',
    },

    /**
     * True once the user clicks the link in the verification email.
     * Some features (e.g. posting reviews, purchasing tickets) require
     * a verified email — checked in the relevant controllers.
     */
    isEmailVerified: {
      type: Boolean,
      default: false,
    },

    /**
     * Hard ban flag set by admins.
     * protect() throws 403 for any request from a banned user,
     * regardless of token validity.
     */
    isBanned: {
      type: Boolean,
      default: false,
    },

    /**
     * Human-readable reason recorded when an admin bans the account.
     * Shown in the admin panel; not exposed to the banned user.
     */
    banReason: {
      type: String,
      trim: true,
      default: '',
    },

    /**
     * ISO date when the ban was applied.
     * Useful for time-limited bans and audit trails.
     */
    bannedAt: {
      type: Date,
      default: null,
    },

    /**
     * Reference to the admin who applied the ban (audit trail).
     */
    bannedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    // ── OAuth (social login) ──────────────────────────────────────────────────

    /**
     * Name of the OAuth provider used to create the account.
     * Null for email/password accounts.
     * 'google' | 'github' | null
     */
    oauthProvider: {
      type: String,
      enum: ['google', 'github', null],
      default: null,
    },

    /**
     * Provider-specific user ID (the 'sub' claim from Google, numeric ID from GitHub).
     * Used to look up the user on subsequent OAuth logins without relying on email,
     * since providers occasionally allow email changes.
     * Sparse index (null values are excluded from the index).
     */
    oauthId: {
      type: String,
      default: null,
    },

    // ── Organizer verification ────────────────────────────────────────────────

    /**
     * Tracks the organizer upgrade lifecycle.
     * See organizerVerificationSchema above for full documentation.
     * Queried in the admin dashboard to list pending applications.
     */
    organizerVerification: {
      type: organizerVerificationSchema,
      default: () => ({ status: 'none' }),
    },

    /**
     * Reference to the full OrganizerProfile document.
     * Set when organizerVerification.status transitions to 'approved'
     * and the profile document is created.
     * Null for all non-organizer accounts.
     */
    organizerProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OrganizerProfile',
      default: null,
    },

    // ── Security tokens (all select: false) ───────────────────────────────────

    /**
     * SHA-256 hash of the email verification token included in the verify link.
     * The raw token lives only in the email; only the hash is persisted.
     * Cleared to null after successful verification.
     */
    emailVerificationToken: {
      type: String,
      select: false,
      default: null,
    },

    /**
     * Expiry date for the email verification token (1 hour from generation).
     * The controller rejects tokens where Date.now() > this value.
     */
    emailVerificationExpires: {
      type: Date,
      select: false,
      default: null,
    },

    /**
     * SHA-256 hash of the password-reset token included in the reset link.
     * Cleared to null after a successful password reset.
     */
    passwordResetToken: {
      type: String,
      select: false,
      default: null,
    },

    /**
     * Expiry date for the password-reset token (1 hour from generation).
     */
    passwordResetExpires: {
      type: Date,
      select: false,
      default: null,
    },

    /**
     * Set to the current timestamp whenever the password is changed.
     * protect() calls passwordChangedAfter(jwt.iat) and rejects any token
     * that was issued before this date — effectively logging out all
     * devices on a password change without needing a token blacklist.
     */
    passwordChangedAt: {
      type: Date,
      select: false,
      default: null,
    },

    /**
     * Array of SHA-256-hashed refresh tokens — one per active device session.
     * Max 5 entries; oldest is evicted when the limit is reached.
     * Storing hashes (not plaintext) means a DB breach yields useless values.
     * select: false → never returned in API responses.
     */
    refreshTokens: {
      type: [String],
      select: false,
      default: [],
    },

    // ── Public profile ────────────────────────────────────────────────────────

    /**
     * Short biography displayed on the user's public profile and, for
     * organizers, on their organizer page.
     * Max 500 characters to keep the UI layout consistent.
     */
    bio: {
      type: String,
      trim: true,
      maxlength: [500, 'Bio cannot exceed 500 characters'],
      default: '',
    },

    /**
     * Optional social/web links. See socialLinksSchema for field docs.
     */
    socialLinks: {
      type: socialLinksSchema,
      default: () => ({}),
    },

    // ── Preferences ───────────────────────────────────────────────────────────

    /**
     * Per-category email opt-in/out toggles.
     * See notificationPrefsSchema for field docs.
     */
    notificationPrefs: {
      type: notificationPrefsSchema,
      default: () => ({}),
    },

    /**
     * BCP 47 language tag for the user's preferred locale.
     * Used to select the email template language and frontend i18n.
     * Defaults to English. Examples: 'en', 'am' (Amharic), 'fr'.
     */
    locale: {
      type: String,
      trim: true,
      default: 'en',
      match: [/^[a-z]{2}(-[A-Z]{2})?$/, 'Locale must be a valid BCP 47 tag (e.g. en, am, fr)'],
    },

    // ── Activity tracking ─────────────────────────────────────────────────────

    /**
     * Timestamp of the most recent successful login.
     * Updated on every login in auth.controller.js.
     * Useful for identifying inactive accounts and displaying
     * "last seen" in the admin panel.
     */
    lastLoginAt: {
      type: Date,
      default: null,
    },

    /**
     * Running count of completed bookings for this user.
     * Denormalized to avoid COUNT queries on the Booking collection
     * when deciding whether a user is eligible to review an event.
     */
    totalBookings: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    /**
     * timestamps: true automatically adds:
     *  createdAt — set once when the document is first inserted
     *  updatedAt — updated by Mongoose on every save() / findOneAndUpdate()
     *
     * Both are indexed by MongoDB automatically as part of the schema.
     */
    timestamps: true,

    /**
     * toJSON / toObject: { virtuals: true }
     * Ensures virtual fields (avatarUrl, isOrganizer, etc.) are included
     * when the document is serialised to JSON for API responses.
     */
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Indexes
// ─────────────────────────────────────────────────────────────────────────────

// email unique index is already created by { unique: true } on the field.

/** Role-based filtering (admin user list, role checks). */
userSchema.index({ role: 1 });

/** Admin ban management — quickly list all banned users. */
userSchema.index({ isBanned: 1 });

/** OAuth login lookup — sparse so null oauthId entries are excluded. */
userSchema.index({ oauthProvider: 1, oauthId: 1 }, { sparse: true });

/** Admin organizer application queue — filter by verification status. */
userSchema.index({ 'organizerVerification.status': 1 });

/** Newest-first user list in admin panel. */
userSchema.index({ createdAt: -1 });

/** Last login — used for inactive account cleanup jobs. */
userSchema.index({ lastLoginAt: 1 }, { sparse: true });

// ─────────────────────────────────────────────────────────────────────────────
// Pre-save hook: password hashing
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Automatically hashes passwordHash whenever it is set to a new plaintext value.
 *
 * Guards:
 *  1. Only runs when passwordHash has been modified (avoids unnecessary bcrypt
 *     work on every unrelated save, e.g. updating the bio).
 *  2. Skips if passwordHash is null (OAuth accounts).
 *  3. Skips if the value is already a bcrypt hash (starts with '$2') to prevent
 *     double-hashing on re-save.
 *
 * Side effect: sets passwordChangedAt to the current time so protect()
 * can invalidate all JWTs issued before the change.
 */
userSchema.pre('save', async function (next) {
  if (!this.isModified('passwordHash') || !this.passwordHash) return next();
  if (this.passwordHash.startsWith('$2')) return next(); // already hashed

  const salt = await bcrypt.genSalt(12); // cost factor 12 ≈ 300 ms/hash
  this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
  this.passwordChangedAt = new Date();
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// Instance methods
// ─────────────────────────────────────────────────────────────────────────────

/**
 * verifyPassword
 *
 * Compares a plain-text candidate password against the stored bcrypt hash.
 * Returns false (not throws) when no hash is set — prevents crashes for
 * OAuth-only accounts where passwordHash is null.
 *
 * @param  {string}           candidate  Plain-text password from the login form
 * @returns {Promise<boolean>}
 */
userSchema.methods.verifyPassword = async function (candidate) {
  if (!this.passwordHash) return false;
  return bcrypt.compare(candidate, this.passwordHash);
};

/**
 * passwordChangedAfter
 *
 * Returns true when the user changed their password AFTER the JWT was issued.
 * Used in protect() to reject tokens that predate a password change,
 * effectively invalidating all sessions on a password reset without a
 * token blacklist or Redis.
 *
 * @param  {number}  jwtIssuedAt  Unix timestamp from the JWT iat claim (seconds)
 * @returns {boolean}
 */
userSchema.methods.passwordChangedAfter = function (jwtIssuedAt) {
  if (!this.passwordChangedAt) return false;
  const changedAtSec = Math.floor(this.passwordChangedAt.getTime() / 1000);
  return changedAtSec > jwtIssuedAt;
};

/**
 * isOrganizerVerified
 *
 * Convenience check used in controllers that need to know whether this
 * user has an active, approved organizer status (not suspended).
 *
 * @returns {boolean}
 */
userSchema.methods.isOrganizerVerified = function () {
  return (
    this.role === 'organizer' &&
    this.organizerVerification?.status === 'approved'
  );
};

/**
 * canPerformOrganizerActions
 *
 * True when the user is a non-suspended organizer OR an admin.
 * Admins can act on behalf of any organizer for support purposes.
 *
 * @returns {boolean}
 */
userSchema.methods.canPerformOrganizerActions = function () {
  if (this.role === 'admin') return true;
  return this.isOrganizerVerified();
};

// ─────────────────────────────────────────────────────────────────────────────
// Static methods
// ─────────────────────────────────────────────────────────────────────────────

/**
 * findByEmail
 *
 * Convenience static for email lookups that does NOT require the caller
 * to remember to lowercase the input — it handles normalisation internally.
 *
 * @param  {string}  email
 * @param  {string}  [extraSelect='']  Additional select string, e.g. '+passwordHash'
 * @returns {Promise<mongoose.Document|null>}
 */
userSchema.statics.findByEmail = function (email, extraSelect = '') {
  return this.findOne({ email: email.toLowerCase().trim() })
    .select(extraSelect || undefined);
};

// ─────────────────────────────────────────────────────────────────────────────
// Virtuals
// ─────────────────────────────────────────────────────────────────────────────

/**
 * avatarUrl
 *
 * Returns the Cloudinary avatar URL if one has been uploaded, otherwise
 * falls back to a generated avatar from UI Avatars using the user's name
 * and a deterministic random background colour.
 * This way every user always has a profile image in the UI.
 */
userSchema.virtual('avatarUrl').get(function () {
  if (this.avatar?.url) return this.avatar.url;
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(this.name)}&background=random&color=fff&size=400`;
});

/**
 * coverImageUrl
 *
 * Returns the Cloudinary cover image URL, or an empty string if none set.
 * Frontend can use this to conditionally render a banner or a placeholder.
 */
userSchema.virtual('coverImageUrl').get(function () {
  return this.coverImage?.url || '';
});

/**
 * isOrganizer
 *
 * Boolean shorthand for role checks in templates and serialised responses.
 * Cleaner than comparing role strings directly on the frontend.
 */
userSchema.virtual('isOrganizer').get(function () {
  return this.role === 'organizer';
});

/**
 * isAdmin
 *
 * Boolean shorthand for role checks.
 */
userSchema.virtual('isAdmin').get(function () {
  return this.role === 'admin';
});

/**
 * verificationStatusLabel
 *
 * Human-readable organizer verification status for display in the dashboard.
 * Returns a plain string so the frontend doesn't need to map enum values.
 */
userSchema.virtual('verificationStatusLabel').get(function () {
  const labels = {
    none: 'Not applied',
    pending: 'Under review',
    approved: 'Verified organizer',
    rejected: 'Application rejected',
    suspended: 'Account suspended',
  };
  return labels[this.organizerVerification?.status] ?? 'Unknown';
});

// ─────────────────────────────────────────────────────────────────────────────
// Model
// ─────────────────────────────────────────────────────────────────────────────

const User = mongoose.model('User', userSchema);

export default User;
