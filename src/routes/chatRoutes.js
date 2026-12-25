import { Router } from 'express';
import { chatService } from '../services/chatService.js';
import { requireAuth } from '../middleware/auth.js';
import { chatLimiter } from '../middleware/rateLimit.js';
import { validateBody, chatMessageSchema } from '../validation/schemas.js';

const router = Router();

router.get('/matches/:matchId/chat', async (req, res, next) => {
  try {
    const limit = Number.parseInt(req.query.limit, 10) || 50;
    const messages = await chatService.getRecentMessages(req.params.matchId, limit);
    res.status(200).json({ matchId: req.params.matchId, messages });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/matches/:matchId/chat',
  requireAuth,
  chatLimiter,
  validateBody(chatMessageSchema),
  async (req, res, next) => {
    try {
      const saved = await chatService.postMessage({
        matchId: req.params.matchId,
        user: req.user,
        message: req.validatedBody.message,
        io: req.app.get('io'),
      });
      res.status(201).json({ message: saved });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
