import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found.`,
    },
  });
}

/**
 * Consistent JSON error handler. Never exposes stack traces or internal secrets in production.
 */
export function errorHandler(err, req, res, _next) {
  const status = Number.isInteger(err.statusCode || err.status) ? err.statusCode || err.status : 500;
  const code = err.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');

  if (status >= 500) {
    logger.error('Unhandled API error', {
      method: req.method,
      path: req.originalUrl,
      message: err.message,
    });
  }

  const payload = {
    error: {
      code,
      message:
        status >= 500 && config.isProduction
          ? 'An unexpected server error occurred.'
          : err.message || 'Request failed.',
    },
  };

  if (err.details) {
    payload.error.details = err.details;
  }

  res.status(status).json(payload);
}

/**
 * Helper to create typed HTTP errors inside services.
 */
export function createHttpError(statusCode, code, message, details = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  if (details) err.details = details;
  return err;
}
