/**
 * Category.js — Category Mongoose Model
 *
 * Flat (or optionally nested) list of event categories managed by admins.
 * Examples: Music, Sports, Technology, Art & Culture, Food & Drink.
 *
 * ── Relationships ────────────────────────────────────────────────────────────
 *  One-to-Many  → Event         (categoryId on Event)
 *  Many-to-One  → Category self (parentId — optional sub-category support)
 *
 * ── Design decisions ─────────────────────────────────────────────────────────
 *  - Kept intentionally flat by default (parentId = null).
 *    Sub-categories are supported but not required — enabling them is a
 *    product decision made in the admin panel.
 *  - eventCount is denormalized for performance. The static method
 *    Category.recountEvents(categoryId) recomputes it from the Event
 *    collection and should be called whenever events are published or
 *    unpublished. Incremental $inc updates handle the hot path.
 *  - coverImage stores both the Cloudinary URL and public_id so the
 *    old asset can be deleted when the admin uploads a replacement.
 */

import mongoose from 'mongoose';

// ── Sub-schema: category image ────────────────────────────────────────────────

/**
 * imageSchema
 *
 *  url      — HTTPS Cloudinary delivery URL. Empty string = no image.
 *  publicId — Cloudinary asset ID required for deletion/replacement.
 *  altText  — Accessibility alt text for screen readers and SEO.
 */
const imageSchema = new mongoose.Schema(
  {
    url: { type: String, trim: true, default: '' },
    publicId: { type: String, trim: true, default: '' },
    altText: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

// ── Main schema ───────────────────────────────────────────────────────────────

const categorySchema = new mongoose.Schema(
  {
    // ── Identity ───────────────────────────────────────────────────────────────

    /**
     * name
     * Human-readable category label shown in the category bar and filters.
     * Unique at the DB level — two categories cannot share a name.
     * Min 2 / max 50 chars.
     */
    name: {
      type: String,
      required: [true, 'Category name is required'],
      unique: true,
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [50, 'Name cannot exceed 50 characters'],
    },

    /**
     * slug
     * URL-safe lowercase identifier used in routes: /categories/:slug
     * Auto-generated from name in the pre-save hook if not explicitly provided.
     * Must remain stable after creation — changing it breaks existing links.
     */
    slug: {
      type: String,
      unique: true,
      lowercase: true,
      trim: true,
    },

    // ── Presentation ──────────────────────────────────────────────────────────

    /**
     * description
     * Short text shown on the category landing page header.
     * Max 200 chars to keep page headers concise.
     */
    description: {
      type: String,
      trim: true,
      maxlength: [200, 'Description cannot exceed 200 characters'],
      default: '',
    },

    /**
     * icon
     * Either a Lucide/Heroicons icon name (e.g. "music-note", "trophy")
     * or a full Cloudinary URL for a custom SVG icon uploaded by an admin.
     * The frontend checks for "http" to decide which rendering path to use.
     */
    icon: {
      type: String,
      trim: true,
      default: 'tag',
    },

    /**
     * color
     * Brand color for the category badge background and card accent.
     * Stored as a hex string: e.g. "#6366f1".
     * Validated to accept 3- or 6-digit hex codes with or without #.
     */
    color: {
      type: String,
      trim: true,
      default: '#6366f1',
      match: [/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/, 'Color must be a valid hex code (e.g. #6366f1)'],
    },

    /**
     * coverImage
     * Wide hero image displayed at the top of the category landing page.
     * Recommended dimensions: 1280 × 400 px.
     * url      — HTTPS CDN URL
     * publicId — Cloudinary asset ID for deletion
     * altText  — Accessibility description
     */
    coverImage: {
      type: imageSchema,
      default: () => ({ url: '', publicId: '', altText: '' }),
    },

    // ── Hierarchy (optional) ──────────────────────────────────────────────────

    /**
     * parentId
     * Self-reference that enables one level of sub-categories.
     * e.g. "Live Music" → parent: "Music"
     * Null for top-level categories (the common case).
     * The admin UI decides whether to expose this — it is optional at the
     * data model level so the feature can be toggled without a migration.
     */
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
      index: true,
    },

    // ── Visibility & ordering ─────────────────────────────────────────────────

    /**
     * isActive
     * False hides the category from all public surfaces (category bar,
     * event creation form, filters). Events already in this category are
     * not deleted — they just stop appearing in category-filtered results.
     */
    isActive: {
      type: Boolean,
      default: true,
    },

    /**
     * sortOrder
     * Controls the display order in the category bar.
     * Lower number → appears first. Ties are broken alphabetically.
     * Allows manual curation without renaming categories.
     */
    sortOrder: {
      type: Number,
      default: 0,
    },

    // ── Denormalized stats ────────────────────────────────────────────────────

    /**
     * eventCount
     * Number of currently published and approved events in this category.
     * Incremented with $inc when an event is published/approved.
     * Decremented with $inc when an event is unpublished, cancelled, or deleted.
     * Can be recomputed from scratch with Category.recountEvents(categoryId).
     * Never goes below 0 (enforced by min: 0).
     */
    eventCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    /**
     * timestamps: true adds createdAt (insertion time) and updatedAt
     * (updated on every save). Both are managed by Mongoose automatically.
     */
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────

// name and slug unique indexes created by { unique: true } on the fields.

/** Default category bar query: active categories in display order */
categorySchema.index({ isActive: 1, sortOrder: 1, name: 1 });

/** Sub-category lookup: find all children of a parent */
categorySchema.index({ parentId: 1, isActive: 1 }, { sparse: true });

// ── Pre-save hook: auto-generate slug ────────────────────────────────────────

/**
 * Generates a URL-safe slug from the category name if one is not provided.
 * Only runs when name is first set — the slug is never regenerated
 * after creation to keep URLs stable.
 *
 * "Live Music & Dance" → "live-music-dance"
 */
categorySchema.pre('save', function (next) {
  if (this.isModified('name') && !this.slug) {
    this.slug = this.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')  // strip non-alphanumeric
      .replace(/\s+/g, '-')          // spaces → hyphens
      .replace(/-+/g, '-')           // collapse consecutive hyphens
      .replace(/^-|-$/g, '');        // strip leading/trailing hyphens
  }
  next();
});

// ── Static methods ────────────────────────────────────────────────────────────

/**
 * recountEvents
 *
 * Recomputes eventCount for a category by counting published + approved
 * events in the Event collection. Useful for periodic reconciliation jobs
 * or after bulk admin operations that bypass the incremental $inc path.
 *
 * @param {string|mongoose.Types.ObjectId} categoryId
 * @returns {Promise<number>}  The new event count
 */
categorySchema.statics.recountEvents = async function (categoryId) {
  const Event = mongoose.model('Event');
  const count = await Event.countDocuments({
    categoryId,
    status: 'published',
    isApproved: true,
  });
  await this.findByIdAndUpdate(categoryId, { eventCount: count });
  return count;
};

/**
 * findActive
 *
 * Returns all active top-level categories sorted by sortOrder then name.
 * Convenience wrapper used by the category bar and event creation form.
 *
 * @returns {Promise<mongoose.Document[]>}
 */
categorySchema.statics.findActive = function () {
  return this.find({ isActive: true, parentId: null })
    .sort({ sortOrder: 1, name: 1 })
    .select('name slug icon color coverImage eventCount');
};

// ── Virtuals ──────────────────────────────────────────────────────────────────

/**
 * hasEvents
 * Quick boolean check used to warn admins before deactivating a category
 * that still has active events.
 */
categorySchema.virtual('hasEvents').get(function () {
  return this.eventCount > 0;
});

/**
 * isSubCategory
 * True when this category has a parent (is a child category).
 */
categorySchema.virtual('isSubCategory').get(function () {
  return this.parentId !== null;
});

const Category = mongoose.model('Category', categorySchema);

export default Category;
