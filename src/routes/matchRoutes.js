import { Router } from 'express';
import { matchService } from '../services/matchService.js';

const router = Router();

router.get('/matches', async (_req, res, next) => {
  try {
    const matches = await matchService.listMatches();
    res.status(200).json({ matches });
  } catch (err) {
    next(err);
  }
});

router.get('/matches/:matchId', async (req, res, next) => {
  try {
    const match = await matchService.getMatch(req.params.matchId);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
});

router.get('/matches/:matchId/scoreboard', async (req, res, next) => {
  try {
    const scoreboard = await matchService.getScoreboard(req.params.matchId);
    res.status(200).json({ scoreboard });
  } catch (err) {
    next(err);
  }
});

router.get('/matches/:matchId/balls', async (req, res, next) => {
  try {
    const data = await matchService.getBalls(req.params.matchId, req.query);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/matches/:matchId/latest', async (req, res, next) => {
  try {
    const data = await matchService.getLatest(req.params.matchId);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/matches/:matchId/cycles', async (req, res, next) => {
  try {
    const limit = Number.parseInt(req.query.limit, 10) || 10;
    const cycles = await matchService.getRecentCycles(req.params.matchId, limit);
    res.status(200).json({ matchId: req.params.matchId, cycles });
  } catch (err) {
    next(err);
  }
});

export default router;
