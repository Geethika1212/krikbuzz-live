import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { userRepo, predictionRepo } from '../db/repositories.js';
import { createHttpError } from '../middleware/errorHandler.js';
import { sanitizePlainText } from '../utils/sanitize.js';

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      role: user.role,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export const authService = {
  async register({ username, email, password, displayName }) {
    const cleanUsername = sanitizePlainText(username, 24);
    const cleanEmail = email.trim().toLowerCase();
    const cleanDisplayName = sanitizePlainText(displayName || cleanUsername, 50);

    const existing = await userRepo.findByEmailOrUsername(cleanEmail, cleanUsername);
    if (existing) {
      const conflictField =
        existing.email.toLowerCase() === cleanEmail ? 'email' : 'username';
      throw createHttpError(
        409,
        'USER_EXISTS',
        `That ${conflictField} is already registered. Try logging in instead.`
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await userRepo.create({
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      displayName: cleanDisplayName,
    });

    const token = signToken(user);
    return { user, token };
  },

  async login({ identifier, email, password }) {
    const lookup = (identifier || email || '').trim();
    const userRow = await userRepo.findByIdentifier(lookup);
    if (!userRow) {
      throw createHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email/username or password.');
    }

    const passwordOk = await bcrypt.compare(password, userRow.password_hash);
    if (!passwordOk) {
      throw createHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email/username or password.');
    }

    const user = await userRepo.findPublicById(userRow.id);
    const token = signToken(user);
    return { user, token };
  },

  async getProfile(userId) {
    const user = await userRepo.findPublicById(userId);
    if (!user) {
      throw createHttpError(404, 'USER_NOT_FOUND', 'User account not found.');
    }
    const predictions = await predictionRepo.getUserPredictions(userId, 20);
    return { user, predictions };
  },

  async updateProfile(userId, { displayName }) {
    const clean = sanitizePlainText(displayName, 50);
    const user = await userRepo.updateDisplayName(userId, clean);
    if (!user) {
      throw createHttpError(404, 'USER_NOT_FOUND', 'User account not found.');
    }
    return user;
  },
};
