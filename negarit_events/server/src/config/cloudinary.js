/**
 * cloudinary.js — Cloudinary SDK Configuration
 *
 * Initialises the Cloudinary v2 SDK with credentials from env.js
 * and exports the configured instance for use in:
 *  - upload.js (multer-storage-cloudinary)
 *  - Any service that needs to delete or transform assets directly
 *
 * Usage:
 *   import cloudinary from '../config/cloudinary.js';
 *   await cloudinary.uploader.destroy(publicId);
 */

import { v2 as cloudinary } from 'cloudinary';
import {
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
} from './env.js';

cloudinary.config({
  cloud_name: CLOUDINARY_CLOUD_NAME,
  api_key:    CLOUDINARY_API_KEY,
  api_secret: CLOUDINARY_API_SECRET,
  secure:     true, // always use https URLs
});

export default cloudinary;
