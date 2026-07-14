/**
 * db.js — Mongoose Connection Manager
 *
 * Responsibilities:
 *  - Establish the MongoDB connection with production-safe options
 *  - Log connection lifecycle events (connected, error, disconnected)
 *  - Gracefully close the connection on process termination signals
 *    so in-flight operations finish and the replica set doesn't
 *    mark this node as unexpectedly gone
 *
 * Called once from index.js before the HTTP server starts.
 * Mongoose internally queues all model operations until the
 * connection is ready, so no guard code is needed in controllers.
 */

import mongoose from 'mongoose';
import { MONGODB_URI, NODE_ENV } from './env.js';
import logger from '../utils/logger.js';

// ── Connection options ────────────────────────────────────────────────────────
const MONGOOSE_OPTIONS = {
  // How long the driver waits for a connection before giving up (ms)
  serverSelectionTimeoutMS: 5_000,

  // Max time a socket can be idle before being closed (ms)
  socketTimeoutMS: 45_000,

  // Connection pool: how many simultaneous connections to MongoDB
  maxPoolSize: 10,

  // Minimum connections kept alive in the pool
  minPoolSize: 2,
};

// ── Connect ───────────────────────────────────────────────────────────────────

/**
 * Opens the Mongoose connection to MongoDB.
 * Throws if the initial connection fails so the process exits
 * with a non-zero code rather than silently running without a DB.
 *
 * @returns {Promise<void>}
 */
export async function connectDB() {
  try {
    // Suppress verbose query logging in production
    if (NODE_ENV === 'development') {
      mongoose.set('debug', (coll, method) => {
        logger.debug(`Mongoose: ${coll}.${method}`);
      });
    }

    await mongoose.connect(MONGODB_URI, MONGOOSE_OPTIONS);
    // Connected event handler below will log the success message
  } catch (err) {
    logger.error(`MongoDB initial connection failed: ${err.message}`);
    throw err; // re-throw so index.js can exit(1)
  }
}

// ── Lifecycle event listeners ─────────────────────────────────────────────────

mongoose.connection.on('connected', () => {
  logger.info(`MongoDB connected → ${mongoose.connection.host}/${mongoose.connection.name}`);
});

mongoose.connection.on('error', (err) => {
  logger.error(`MongoDB connection error: ${err.message}`);
});

mongoose.connection.on('disconnected', () => {
  logger.warn('MongoDB disconnected');
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────

/**
 * Closes the Mongoose connection cleanly.
 * Registered as a handler for SIGINT and SIGTERM in index.js.
 *
 * @param {string} signal  - The OS signal that triggered the shutdown
 * @returns {Promise<void>}
 */
export async function disconnectDB(signal) {
  logger.info(`${signal} received — closing MongoDB connection`);
  await mongoose.connection.close();
  logger.info('MongoDB connection closed');
}
