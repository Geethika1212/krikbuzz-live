import { Router } from 'express';
import { askTheMatch, getAiStatus } from '../services/aiService.js';
import { matchService } from '../services/matchService.js';
import { ballRepo } from '../db/repositories.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validateBody, askMatchSchema } from '../validation/schemas.js';
import { config } from '../config/env.js';

const router = Router();

router.get('/ai/status', (_req, res) => {
  res.status(200).json(getAiStatus());
});

async function handleAsk(matchId, question, res, next) {
  try {
    const match = await matchService.getMatch(matchId);
    const recentBalls = await ballRepo.getRecentBalls(matchId, 20);
    const result = await askTheMatch({
      question,
      scoreboard: match.scoreboard,
      recentBalls,
    });

    if (!result.ok) {
      const status =
        result.code === 'AI_NOT_CONFIGURED'
          ? 503
          : result.code === 'AI_QUOTA'
          ? 429
          : result.code === 'AI_TIMEOUT'
          ? 504
          : 502;
      return res.status(status).json({
        error: {
          code: result.code,
          configured: result.configured,
          message: result.message,
        },
      });
    }

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

router.post(
  '/matches/:matchId/ask',
  aiLimiter,
  validateBody(askMatchSchema),
  (req, res, next) => handleAsk(req.params.matchId, req.validatedBody.question, res, next)
);

router.post(
  '/ai/ask',
  aiLimiter,
  validateBody(askMatchSchema),
  (req, res, next) =>
    handleAsk(req.validatedBody.matchId || config.demoMatchId, req.validatedBody.question, res, next)
);

export default router;
