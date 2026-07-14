/**
 * category.controller.js — Category CRUD Controller
 *
 * Handlers:
 *  listCategories   GET  /categories
 *  getCategory      GET  /categories/:slug
 *  getCategoryById  GET  /categories/:id/details  (admin)
 *  createCategory   POST /categories              (admin)
 *  updateCategory   PUT  /categories/:id          (admin)
 *  deleteCategory   DELETE /categories/:id        (admin)
 */

import { Category } from '../models/index.js';
import catchAsync   from '../utils/catchAsync.js';
import { ApiError } from '../utils/apiError.js';
import {
  sendSuccess,
  sendCreated,
  sendNoContent,
  sendPaginated,
} from '../utils/apiResponse.js';
import { getPaginationParams, getSortParams } from '../utils/pagination.js';

// ── public ────────────────────────────────────────────────────────────────────

export const listCategories = catchAsync(async (req, res) => {
  const { page, limit, skip } = getPaginationParams(req.query);
  const sort = getSortParams(req.query.sort, { sortOrder: 1, name: 1 });

  const filter = {};
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive;
  if (req.query.parentId) filter.parentId = req.query.parentId;
  // Default public listing: active top-level only
  if (filter.isActive === undefined && filter.parentId === undefined) {
    filter.isActive  = true;
    filter.parentId  = null;
  }

  const [data, total] = await Promise.all([
    Category.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .select('-__v'),
    Category.countDocuments(filter),
  ]);

  return sendPaginated(res, 'Categories retrieved.', data, { page, limit, total });
});

export const getCategory = catchAsync(async (req, res) => {
  const category = await Category.findOne({ slug: req.params.slug }).select('-__v');
  if (!category) throw new ApiError(404, 'Category not found.');
  return sendSuccess(res, 200, 'Category retrieved.', category);
});

// ── admin ─────────────────────────────────────────────────────────────────────

export const getCategoryById = catchAsync(async (req, res) => {
  const category = await Category.findById(req.params.id).select('-__v');
  if (!category) throw new ApiError(404, 'Category not found.');
  return sendSuccess(res, 200, 'Category retrieved.', category);
});

export const createCategory = catchAsync(async (req, res) => {
  const exists = await Category.findOne({ name: new RegExp(`^${req.body.name}$`, 'i') });
  if (exists) throw new ApiError(409, `Category '${req.body.name}' already exists.`);

  const category = await Category.create(req.body);
  return sendCreated(res, 'Category created.', category);
});

export const updateCategory = catchAsync(async (req, res) => {
  // If renaming, check for duplicates
  if (req.body.name) {
    const exists = await Category.findOne({
      name: new RegExp(`^${req.body.name}$`, 'i'),
      _id:  { $ne: req.params.id },
    });
    if (exists) throw new ApiError(409, `Category '${req.body.name}' already exists.`);
  }

  const category = await Category.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!category) throw new ApiError(404, 'Category not found.');
  return sendSuccess(res, 200, 'Category updated.', category);
});

export const deleteCategory = catchAsync(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) throw new ApiError(404, 'Category not found.');

  if (category.eventCount > 0) {
    throw new ApiError(
      400,
      `Cannot delete category '${category.name}' — it has ${category.eventCount} active events. Reassign events first.`
    );
  }

  await category.deleteOne();
  return sendNoContent(res);
});
