import { matchRepo, predictionRepo, userRepo } from '../db/repositories.js';
import { createHttpError } from '../middleware/errorHandler.js';
import { TOTAL_BANDS } from './cricketEngine.js';

export const SCORING_RULES = {
  correctWinnerPoints: 10,
  correctTotalBandBonus: 5,
  totalBands: TOTAL_BANDS,
  description:
    'Pick the match winner (SLR, MTK, or TIE) for +10 points. Optionally predict the combined match total band for +5 bonus points.',
};

export const predictionService = {
  async getMatchPredictions(matchId, userId = null) {
    const match = await matchRepo.getMatchById(matchId);
    if (!match) {
      throw createHttpError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
    }

    const cycle = match.currentCycle;
    const stats = await predictionRepo.getCycleStats(matchId, cycle);
    const myPrediction = userId
      ? await predictionRepo.findByUserAndCycle(userId, matchId, cycle)
      : null;

    return {
      matchId,
      cycle,
      stats,
      myPrediction,
      scoringRules: SCORING_RULES,
    };
  },

  async createPrediction({ userId, matchId, predictedWinner, predictedTotalBand, io = null }) {
    const match = await matchRepo.getMatchById(matchId);
    if (!match) {
      throw createHttpError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
    }

    const cycle = match.currentCycle;
    const existing = await predictionRepo.findByUserAndCycle(userId, matchId, cycle);
    if (existing) {
      throw createHttpError(
        409,
        'DUPLICATE_PREDICTION',
        `You already submitted a prediction for Cycle #${cycle}. Wait for the next cycle to predict again.`
      );
    }

    const prediction = await predictionRepo.create({
      userId,
      matchId,
      cycle,
      predictedWinner,
      predictedTotalBand: predictedTotalBand || null,
    });

    const stats = await predictionRepo.getCycleStats(matchId, cycle);

    if (io) {
      io.to(`match:${matchId}`).emit('prediction:updated', {
        matchId,
        cycle,
        stats,
      });
    }

    return { prediction, stats };
  },

  async getUserHistory(userId) {
    return predictionRepo.getUserPredictions(userId, 30);
  },

  async getLeaderboard(limit = 25) {
    const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
    return userRepo.getLeaderboard(safeLimit);
  },
};
