/**
 * user.controller.js — User Profile & Admin User Management Controller
 *
 * Handlers:
 *  getProfile              GET  /users/:id
 *  updateMyProfile         PUT  /users/me
 *  updateNotificationPrefs PATCH /users/me/notifications
 *  deleteMyAccount         DELETE /users/me
 *  listUsers               GET  /users          (admin)
 *  adminGetUser            GET  /users/:id/admin (admin)
 *  adminUpdateUser         PUT  /users/:id       (admin)
 *  banUser                 PATCH /users/:id/ban  (admin)
 *  unbanUser               PATCH /users/:id/unban(admin)
 */

import { User }   from '../models/index.js';
import catchAsync from '../utils/catchAsync.js';
import { ApiError } from '../utils/apiError.js';
import {
  sendSuccess,
  sendNoContent,
  sendPaginated,
} from '../utils/apiResponse.js';
import { getPaginationParams, getSortParams } from '../utils/pagination.js';

// ── public profile ────────────────────────────────────────────────────────────

export const getProfile = catchAsync(async (req, res) => {
  const user = await User.findById(req.params.id)
    .select('name avatar coverImage bio socialLinks role createdAt organizerVerification.status');

  if (!user) throw new ApiError(404, 'User not found.');
  return sendSuccess(res, 200, 'User profile retrieved.', user);
});

// ── authenticated user — self management ─────────────────────────────────────

export const updateMyProfile = catchAsync(async (req, res) => {
  // Disallow role / sensitive field changes through this endpoint
  const FORBIDDEN = ['role', 'email', 'passwordHash', 'refreshTokens', 'isBanned'];
  FORBIDDEN.forEach((f) => delete req.body[f]);

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: req.body },
    { new: true, runValidators: true }
  );

  return sendSuccess(res, 200, 'Profile updated.', {
    id:    user._id,
    name:  user.name,
    email: user.email,
    bio:   user.bio,
    avatar: user.avatar,
    coverImage: user.coverImage,
    socialLinks: user.socialLinks,
    phone:  user.phone,
    locale: user.locale,
  });
});

export const updateNotificationPrefs = catchAsync(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { notificationPrefs: req.body } },
    { new: true, runValidators: true }
  ).select('notificationPrefs');

  return sendSuccess(res, 200, 'Notification preferences updated.', user.notificationPrefs);
});

export const deleteMyAccount = catchAsync(async (req, res) => {
  // Soft-delete: ban + anonymise rather than hard delete
  // so existing bookings and reviews keep referential integrity
  await User.findByIdAndUpdate(req.user._id, {
    isBanned:   true,
    banReason:  'Account deleted by user',
    email:      `deleted_${req.user._id}@negarit.deleted`,
    name:       'Deleted User',
    avatar:     { url: '', publicId: '' },
    refreshTokens: [],
  });

  return sendNoContent(res);
});

// ── admin — user management ───────────────────────────────────────────────────

export const listUsers = catchAsync(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const sort = getSortParams(req.query.sort, { createdAt: -1 });

  const filter = {};
  if (req.query.role)     filter.role     = req.query.role;
  if (req.query.isBanned !== undefined) filter.isBanned = req.query.isBanned;
  if (req.query.q) {
    filter.$or = [
      { name:  new RegExp(req.query.q, 'i') },
      { email: new RegExp(req.query.q, 'i') },
    ];
  }

  const [data, total] = await Promise.all([
    User.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .select('name email role isBanned avatar createdAt lastLoginAt organizerVerification.status'),
    User.countDocuments(filter),
  ]);

  return sendPaginated(res, 'Users retrieved.', data, { page, limit, total });
});

export const adminGetUser = catchAsync(async (req, res) => {
  const user = await User.findById(req.params.id)
    .select('-passwordHash -refreshTokens -emailVerificationToken -passwordResetToken');

  if (!user) throw new ApiError(404, 'User not found.');
  return sendSuccess(res, 200, 'User retrieved.', user);
});

export const adminUpdateUser = catchAsync(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  ).select('-passwordHash -refreshTokens');

  if (!user) throw new ApiError(404, 'User not found.');
  return sendSuccess(res, 200, 'User updated.', user);
});

export const banUser = catchAsync(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found.');
  if (user.role === 'admin') throw new ApiError(400, 'Cannot ban an admin account.');

  user.isBanned     = true;
  user.banReason    = req.body.reason || 'Policy violation';
  user.bannedAt     = new Date();
  user.bannedBy     = req.user._id;
  user.refreshTokens = []; // invalidate all sessions
  await user.save({ validateBeforeSave: false });

  return sendSuccess(res, 200, 'User banned.', {
    _id: user._id, isBanned: true, banReason: user.banReason,
  });
});

export const unbanUser = catchAsync(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { $set: { isBanned: false, banReason: '', bannedAt: null, bannedBy: null } },
    { new: true }
  ).select('_id name email isBanned');

  if (!user) throw new ApiError(404, 'User not found.');
  return sendSuccess(res, 200, 'User unbanned.', user);
});
