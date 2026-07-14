/**
 * errorHandler.js — Global Express Error Handler
 *
 * Must be the LAST middleware registered in app.js (after all routes).
 * Express identifies it as an error handler because it accepts 4 args: (err, req, res, next).
 *
 * Handles three categories of errors:
 *
 *  1. Operational ApiErrors   — thrown deliberately in controllers/services.
 *     Sent as-is with their statusCode and message.
 *
 *  2. Known Mongoose errors   — CastError, ValidationError, duplicate key (11000).
 *     Normalised into user-friendly 400/422/409 ApiErrors before responding.
 *
 *  3. Unknown / programmer errors — bugs, unhandled cases.
 *     Logged in full; response is a generic 500 (never leaks internals in production).
 */

import mongoose from 'mongoose';
import { ApiError } from '../utils/apiError.js';
import logger from '../utils/logger.js';
import { NODE_ENV } from '../config/env.js';

// ── Mongoose error normalisers ────────────────────────────────────────────────

/**
 * Mongoose CastError — e.g. an invalid ObjectId in a route param.
 * "Cast to ObjectId failed for value '123abc' at path '_id'"
 */
const handleCastError = (err) =>
  new ApiError(400, `Invalid value for field '${err.path}': ${err.value}`);

/**
 * Mongoose ValidationError — one or more schema-level validations failed.
 * Collects all field messages into the errors[] array.
 */
const handleValidationError = (err) => {
  const errors = Object.values(err.errors).map((e) => ({
    field:   e.path,
    message: e.message,
  }));
  return new ApiError(422, 'Validation failed', errors);
};

/**
 * MongoDB duplicate key error (code 11000).
 * Extracts the field name from the keyValue object.
 */
const handleDuplicateKeyError = (err) => {
  const field   = Object.keys(err.keyValue || {})[0] || 'field';
  const value   = err.keyValue?.[field];
  return new ApiError(
    409,
    `'${value}' is already taken for ${field}. Please use a different value.`
  );
};

/**
 * JWT errors from jsonwebtoken library.
 */
const handleJWTError = () =>
  new ApiError(401, 'Invalid token. Please log in again.');

const handleJWTExpiredError = () =>
  new ApiError(401, 'Your session has expired. Please log in again.');

// ── Response builders ────────────────────────────────────────────────────────

const sendDevError = (err, res) => {
  // In development send the full error including stack trace
  res.status(err.statusCode).json({
    success:    false,
    status:     err.status,
    message:    err.message,
    errors:     err.errors || [],
    stack:      err.stack,
  });
};

const sendProdError = (err, res) => {
  if (err.isOperational) {
    // Trusted, operational error — safe to surface to the client
    res.status(err.statusCode).json({
      success:  false,
      status:   err.status,
      message:  err.message,
      errors:   err.errors || [],
    });
  } else {
    // Unknown error — log it but send a generic message
    logger.error('UNHANDLED ERROR', { message: err.message, stack: err.stack });
    res.status(500).json({
      success:  false,
      status:   'error',
      message:  'Something went wrong. Please try again later.',
      errors:   [],
    });
  }
};

// ── Main error handler ────────────────────────────────────────────────────────

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Attach defaults so all branches can safely read these fields
  err.statusCode = err.statusCode || 500;
  err.status     = err.status     || 'error';

  // Log every error (stack only for non-operational / 5xx)
  if (!err.isOperational || err.statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} — ${err.message}`, {
      statusCode: err.statusCode,
      stack:      err.stack,
    });
  } else {
    logger.warn(`${req.method} ${req.originalUrl} — ${err.message}`, {
      statusCode: err.statusCode,
    });
  }

  if (NODE_ENV === 'development') {
    sendDevError(err, res);
    return;
  }

  // Production: normalise known library errors into ApiErrors
  let error = err;

  if (error instanceof mongoose.Error.CastError)       error = handleCastError(error);
  if (error instanceof mongoose.Error.ValidationError) error = handleValidationError(error);
  if (error.code === 11000)                            error = handleDuplicateKeyError(error);
  if (error.name === 'JsonWebTokenError')              error = handleJWTError();
  if (error.name === 'TokenExpiredError')              error = handleJWTExpiredError();

  sendProdError(error, res);
};

export default errorHandler;
