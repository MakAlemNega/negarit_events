/**
 * index.js — Server Entry Point
 *
 * Responsibilities (in order):
 *  1. Load and validate environment variables  (via app.js → config/env.js)
 *  2. Connect to MongoDB
 *  3. Start the HTTP server
 *  4. Register graceful shutdown handlers for SIGINT and SIGTERM
 *
 * This file is intentionally kept thin — all Express configuration
 * lives in app.js and all DB logic lives in config/db.js.
 *
 * Start the server:
 *   node src/index.js          (production)
 *   nodemon src/index.js       (development — see package.json "dev" script)
 */

import app               from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { PORT, NODE_ENV }          from './config/env.js';
import logger                      from './utils/logger.js';

// ── Boot sequence ─────────────────────────────────────────────────────────────

async function bootstrap() {
  try {
    // 1. Connect to MongoDB — throws if the initial connection fails
    await connectDB();

    // 2. Start the HTTP server
    const server = app.listen(PORT, () => {
      logger.info(`
╔══════════════════════════════════════════════╗
║         Negarit Events API — Running          ║
╠══════════════════════════════════════════════╣
║  Environment : ${NODE_ENV.padEnd(28)}  ║
║  Port        : ${String(PORT).padEnd(28)}  ║
║  API Base    : http://localhost:${String(PORT).padEnd(14)}/api/v1  ║
╚══════════════════════════════════════════════╝
      `.trim());
    });

    // ── Graceful shutdown ───────────────────────────────────────────────────

    /**
     * Closes the HTTP server (stops accepting new connections),
     * waits for in-flight requests to finish, then closes MongoDB.
     *
     * @param {string} signal - OS signal name ('SIGINT' | 'SIGTERM')
     */
    const shutdown = async (signal) => {
      logger.info(`${signal} received — starting graceful shutdown`);

      // Give in-flight requests up to 10 seconds to complete
      server.close(async () => {
        logger.info('HTTP server closed');
        try {
          await disconnectDB(signal);
          logger.info('Graceful shutdown complete');
          process.exit(0);
        } catch (err) {
          logger.error(`Error during shutdown: ${err.message}`);
          process.exit(1);
        }
      });

      // Force-kill if shutdown takes longer than 10 seconds
      setTimeout(() => {
        logger.error('Graceful shutdown timed out — forcing exit');
        process.exit(1);
      }, 10_000);
    };

    process.on('SIGINT',  () => shutdown('SIGINT'));   // Ctrl+C in terminal
    process.on('SIGTERM', () => shutdown('SIGTERM'));   // Docker / Kubernetes stop

    // ── Unhandled errors ────────────────────────────────────────────────────
    // These should never reach here in a well-written app but are caught
    // as a last resort to prevent silent failures.

    process.on('unhandledRejection', (reason) => {
      logger.error('Unhandled Promise Rejection', { reason });
      // Gracefully shut down instead of crashing silently
      shutdown('unhandledRejection');
    });

    process.on('uncaughtException', (err) => {
      logger.error('Uncaught Exception', { message: err.message, stack: err.stack });
      // Uncaught exceptions leave the process in an undefined state — exit fast
      process.exit(1);
    });

  } catch (err) {
    // connectDB() threw — cannot start without a database
    logger.error(`Failed to start server: ${err.message}`);
    process.exit(1);
  }
}

bootstrap();
