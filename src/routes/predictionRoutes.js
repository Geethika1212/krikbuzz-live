import { Router } from 'express';
import { predictionService } from '../services/predictionService.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import { validateBody, predictionSchema } from '../validation/schemas.js';

const router = Router();

router.get('/matches/:matchId/predictions', optionalAuth, async (req, res, next) => {
  try {
    const data = await predictionService.getMatchPredictions(
      req.params.matchId,
      req.user?.id || null
    );
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/matches/:matchId/predictions',
  requireAuth,
  validateBody(predictionSchema),
  async (req, res, next) => {
    try {
      const result = await predictionService.createPrediction({
        userId: req.user.id,
        matchId: req.params.matchId,
        predictedWinner: req.validatedBody.predictedWinner,
        predictedTotalBand: req.validatedBody.predictedTotalBand,
        io: req.app.get('io'),
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const predictions = await predictionService.getUserHistory(req.user.id);
    res.status(200).json({ predictions });
  } catch (err) {
    next(err);
  }
});

router.get('/leaderboard', async (req, res, next) => {
  try {
    const limit = Number.parseInt(req.query.limit, 10) || 25;
    const leaderboard = await predictionService.getLeaderboard(limit);
    res.status(200).json({ leaderboard });
  } catch (err) {
    next(err);
  }
});

export default router;
