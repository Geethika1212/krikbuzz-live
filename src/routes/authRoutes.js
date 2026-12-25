import { Router } from 'express';
import { authService } from '../services/authService.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import {
  validateBody,
  registerSchema,
  loginSchema,
  updateProfileSchema,
} from '../validation/schemas.js';

const router = Router();

router.post('/auth/register', authLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const result = await authService.register(req.validatedBody);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/auth/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const result = await authService.login(req.validatedBody);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/auth/me', requireAuth, async (req, res) => {
  res.status(200).json({ user: req.user });
});

router.get('/profile', requireAuth, async (req, res, next) => {
  try {
    const profile = await authService.getProfile(req.user.id);
    res.status(200).json(profile);
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', requireAuth, validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const user = await authService.updateProfile(req.user.id, req.validatedBody);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
});

export default router;
