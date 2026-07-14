/**
 * app.js — Express Application Factory
 *
 * Creates and configures the Express app with all global middleware,
 * then mounts the route aggregator. Does NOT start the HTTP server —
 * that responsibility belongs to index.js so the app can also be
 * imported cleanly in tests without binding to a port.
 *
 * Middleware registration order matters:
 *  1. Security headers    (helmet)
 *  2. Trust proxy         (needed for accurate IP behind load balancers)
 *  3. CORS
 *  4. Global rate limiter
 *  5. Request body parsers
 *  6. Cookie parser
 *  7. Data sanitisation   (mongo-sanitize, hpp)
 *  8. Request logger      (morgan → winston)
 *  9. API routes
 * 10. 404 handler
 * 11. Global error handler  ← must be last
 */

import express        from 'express';
import helmet         from 'helmet';
import cors           from 'cors';
import cookieParser   from 'cookie-parser';
import morgan         from 'morgan';
import mongoSanitize  from 'express-mongo-sanitize';
import hpp            from 'hpp';

import { NODE_ENV, API_VERSION, CLIENT_ORIGINS, COOKIE_SECRET } from './config/env.js';
import { globalLimiter }  from './middleware/rateLimiter.js';
import errorHandler        from './middleware/errorHandler.js';
import apiRouter           from './routes/index.js';
import logger              from './utils/logger.js';
import { ApiError }        from './utils/apiError.js';

// ── Create app ────────────────────────────────────────────────────────────────

const app = express();

// ── 1. Security headers (Helmet) ─────────────────────────────────────────────
// Sets a strong default set of HTTP security headers.
// Content-Security-Policy is configured to allow the frontend origin.
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // allow CDN images
    contentSecurityPolicy: NODE_ENV === 'production'
      ? {
          directives: {
            defaultSrc:  ["'self'"],
            scriptSrc:   ["'self'"],
            styleSrc:    ["'self'", "'unsafe-inline'"],
            imgSrc:      ["'self'", 'data:', 'https://res.cloudinary.com'],
            connectSrc:  ["'self'", ...CLIENT_ORIGINS],
            fontSrc:     ["'self'"],
            objectSrc:   ["'none'"],
            upgradeInsecureRequests: [],
          },
        }
      : false, // disable CSP in development for easier debugging
  })
);

// ── 2. Trust proxy ────────────────────────────────────────────────────────────
// Required so express-rate-limit and logging see the real client IP
// when the app sits behind a reverse proxy (Nginx, Cloudflare, etc.)
app.set('trust proxy', 1);

// ── 3. CORS ───────────────────────────────────────────────────────────────────
const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, server-to-server)
    if (!origin) return callback(null, true);

    if (CLIENT_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new ApiError(403, `CORS: origin '${origin}' is not allowed`));
    }
  },
  credentials:          true,   // allow cookies / Authorization header
  methods:              ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders:       ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders:       ['RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
  optionsSuccessStatus: 200,     // some legacy browsers choke on 204
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions)); // preflight for all routes

// ── 4. Global rate limiter ────────────────────────────────────────────────────
app.use(globalLimiter);

// ── 5. Body parsers ───────────────────────────────────────────────────────────
// Stripe webhooks need the raw body for signature verification,
// so the raw parser is applied BEFORE the JSON parser, only on that path.
app.use(
  '/api/v1/webhooks/stripe',
  express.raw({ type: 'application/json' })
);

app.use(express.json({ limit: '10kb' }));          // reject suspiciously large bodies
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// ── 6. Cookie parser ──────────────────────────────────────────────────────────
// Signs cookies with COOKIE_SECRET so they cannot be tampered with client-side.
app.use(cookieParser(COOKIE_SECRET));

// ── 7. Data sanitisation ──────────────────────────────────────────────────────
// mongoSanitize: strips keys starting with '$' or containing '.'
//   → prevents NoSQL injection attacks like { email: { "$gt": "" } }
app.use(mongoSanitize());

// hpp: removes duplicate query-string parameters
//   → prevents HTTP Parameter Pollution e.g. ?sort=asc&sort=desc
app.use(hpp({
  // Fields where multiple values are intentional (e.g. filter arrays)
  whitelist: ['tags', 'category', 'status'],
}));

// ── 8. HTTP request logger ────────────────────────────────────────────────────
if (NODE_ENV !== 'test') {
  // Stream Morgan output through Winston so all logs go to the same place
  const morganStream = {
    write: (message) => logger.http(message.trim()),
  };

  const morganFormat = NODE_ENV === 'development'
    ? 'dev'
    : ':remote-addr :method :url :status :res[content-length] - :response-time ms';

  app.use(morgan(morganFormat, { stream: morganStream }));
}

// ── 9. API routes ─────────────────────────────────────────────────────────────
app.use(`/api/${API_VERSION}`, apiRouter);

// ── 10. 404 — unmatched routes ────────────────────────────────────────────────
app.all('*', (req, res, next) => {
  next(new ApiError(404, `Cannot ${req.method} ${req.originalUrl}`));
});

// ── 11. Global error handler ──────────────────────────────────────────────────
// Must be registered last — Express identifies 4-arg functions as error handlers
app.use(errorHandler);

export default app;
