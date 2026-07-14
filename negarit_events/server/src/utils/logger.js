/**
 * logger.js — Winston Application Logger
 *
 * Provides a single, shared logger instance used across every module.
 *
 * Transports:
 *  - Console   → always active; colorized in development, JSON in production
 *  - File      → error-only log  (logs/error.log),  rotated daily, kept 30 days
 *  - File      → combined log    (logs/combined.log), rotated daily, kept 14 days
 *
 * Log levels (lowest → highest severity):
 *   debug < info < warn < error
 *
 * Usage:
 *   import logger from '../utils/logger.js';
 *   logger.info('Server started on port 5000');
 *   logger.error('DB connection failed', { error: err.message });
 */

import { createLogger, format, transports } from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { NODE_ENV } from '../config/env.js';

const { combine, timestamp, printf, colorize, errors, json, splat } = format;

// ── Custom console format (development) ──────────────────────────────────────
const devFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),   // print stack traces for Error objects
  splat(),                   // enable printf-style interpolation
  printf(({ level, message, timestamp, stack, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${timestamp} [${level}]: ${stack || message}${metaStr}`;
  })
);

// ── JSON format (production / file transports) ────────────────────────────────
const prodFormat = combine(
  timestamp(),
  errors({ stack: true }),
  splat(),
  json()
);

// ── File transport: error-only ────────────────────────────────────────────────
const errorFileTransport = new DailyRotateFile({
  filename:      'logs/error-%DATE%.log',
  datePattern:   'YYYY-MM-DD',
  level:         'error',
  maxFiles:      '30d',
  maxSize:       '20m',
  zippedArchive: true,
  format:        prodFormat,
});

// ── File transport: all levels ────────────────────────────────────────────────
const combinedFileTransport = new DailyRotateFile({
  filename:      'logs/combined-%DATE%.log',
  datePattern:   'YYYY-MM-DD',
  maxFiles:      '14d',
  maxSize:       '50m',
  zippedArchive: true,
  format:        prodFormat,
});

// ── Logger instance ───────────────────────────────────────────────────────────
const logger = createLogger({
  // In test mode silence all output so test runner output stays clean
  silent: NODE_ENV === 'test',

  level: NODE_ENV === 'production' ? 'info' : 'debug',

  transports: [
    // Console transport — format depends on environment
    new transports.Console({
      format: NODE_ENV === 'development' ? devFormat : prodFormat,
    }),
    // File transports — always active (useful in staging too)
    errorFileTransport,
    combinedFileTransport,
  ],

  // Catch uncaught exceptions and unhandled rejections and log before crash
  exceptionHandlers: [
    new transports.File({ filename: 'logs/exceptions.log', format: prodFormat }),
  ],
  rejectionHandlers: [
    new transports.File({ filename: 'logs/rejections.log', format: prodFormat }),
  ],
});

export default logger;
