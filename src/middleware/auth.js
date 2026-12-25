import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { userRepo } from '../db/repositories.js';

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

/**
 * Strict auth middleware: rejects missing or invalid JWT with HTTP 401.
 */
export async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Authentication required. Please log in first.',
        },
      });
    }

    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await userRepo.findPublicById(decoded.sub);
    if (!user) {
      return res.status(401).json({
        error: {
          code: 'INVALID_TOKEN',
          message: 'Your session is no longer valid. Please log in again.',
        },
      });
    }

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({
      error: {
        code: 'INVALID_TOKEN',
        message: 'Invalid or expired authentication token.',
      },
    });
  }
}

/**
 * Optional auth middleware: attaches req.user if a valid token is present, otherwise continues as guest.
 */
export async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (!token) return next();
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await userRepo.findPublicById(decoded.sub);
    if (user) req.user = user;
  } catch {
    // Ignore invalid tokens for guest-accessible routes
  }
  return next();
}
