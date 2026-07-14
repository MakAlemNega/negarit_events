/**
 * upload.js — Multer + Cloudinary File Upload Middleware
 *
 * Configures multer to stream uploads directly to Cloudinary
 * using multer-storage-cloudinary. Files never touch the server's disk.
 *
 * Exports purpose-specific upload middlewares:
 *
 *   uploadEventCover   — single image for event cover (max 5MB)
 *   uploadEventGallery — up to 10 images for event gallery (max 5MB each)
 *   uploadAvatar       — single image for user/organizer avatar (max 2MB)
 *   uploadOrganizerLogo— single image for organizer logo (max 2MB)
 *
 * Usage in a route:
 *   router.post('/events', protect, uploadEventCover, validate(schema), createEvent);
 *   // After middleware runs: req.file  → single file
 *   //                        req.files → array for multi-upload
 *
 * Each uploaded file object includes:
 *   path       — Cloudinary secure URL
 *   filename   — Cloudinary public_id (needed for deletion)
 */

import multer from 'multer';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import cloudinary from '../config/cloudinary.js';
import { ApiError } from '../utils/apiError.js';

// ── Allowed MIME types ────────────────────────────────────────────────────────

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

const imageFileFilter = (req, file, cb) => {
  if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new ApiError(400, `Unsupported file type: ${file.mimetype}. Allowed: JPEG, PNG, WEBP`),
      false
    );
  }
};

// ── Storage factory ───────────────────────────────────────────────────────────

/**
 * Creates a Cloudinary storage engine for a specific folder and transformation.
 *
 * @param {string} folder          - Cloudinary folder path
 * @param {object} [transformation] - Optional Cloudinary transformation
 */
const makeCloudinaryStorage = (folder, transformation = {}) =>
  new CloudinaryStorage({
    cloudinary,
    params: {
      folder,
      allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
      transformation,
      // Use a unique public_id to prevent filename collisions
      public_id: (req, file) => {
        const timestamp = Date.now();
        const original  = file.originalname.replace(/\.[^.]+$/, '').replace(/\s+/g, '-');
        return `${original}-${timestamp}`;
      },
    },
  });

// ── Multer instances ──────────────────────────────────────────────────────────

/** Event cover image — single file, max 5 MB, auto-resized to 1280×720 */
export const uploadEventCover = multer({
  storage:    makeCloudinaryStorage('negarit/events/covers', [
    { width: 1280, height: 720, crop: 'fill', quality: 'auto' },
  ]),
  fileFilter: imageFileFilter,
  limits:     { fileSize: 5 * 1024 * 1024 }, // 5 MB
}).single('coverImage');

/** Event gallery — up to 10 files, max 5 MB each */
export const uploadEventGallery = multer({
  storage:    makeCloudinaryStorage('negarit/events/gallery', [
    { width: 1280, height: 720, crop: 'fill', quality: 'auto' },
  ]),
  fileFilter: imageFileFilter,
  limits:     { fileSize: 5 * 1024 * 1024 },
}).array('gallery', 10);

/** User avatar — single file, max 2 MB, cropped to square */
export const uploadAvatar = multer({
  storage:    makeCloudinaryStorage('negarit/users/avatars', [
    { width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto' },
  ]),
  fileFilter: imageFileFilter,
  limits:     { fileSize: 2 * 1024 * 1024 }, // 2 MB
}).single('avatar');

/** Organizer logo — single file, max 2 MB */
export const uploadOrganizerLogo = multer({
  storage:    makeCloudinaryStorage('negarit/organizers/logos', [
    { width: 400, height: 400, crop: 'pad', background: 'white', quality: 'auto' },
  ]),
  fileFilter: imageFileFilter,
  limits:     { fileSize: 2 * 1024 * 1024 },
}).single('logo');
