import { matchRepo, ballRepo } from '../db/repositories.js';
import { createHttpError } from '../middleware/errorHandler.js';

export const matchService = {
  async listMatches() {
    const matches = await matchRepo.listMatches();
    return matches.map((m) => ({
      id: m.id,
      title: m.title,
      format: m.format,
      oversPerInnings: m.oversPerInnings,
      status: m.status,
      isSimulated: m.isSimulated,
      teamA: { name: m.teamAName, short: m.teamAShort },
      teamB: { name: m.teamBName, short: m.teamBShort },
      currentCycle: m.currentCycle,
      lastSeq: m.lastSeq,
      scoreboard: m.stateJson?.scoreboard || null,
      lastResult: m.lastResult,
      updatedAt: m.updatedAt,
    }));
  },

  async getMatch(matchId) {
    const match = await matchRepo.getMatchById(matchId);
    if (!match) {
      throw createHttpError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
    }
    const scoreboard = match.stateJson?.scoreboard || null;
    return {
      id: match.id,
      title: match.title,
      format: match.format,
      oversPerInnings: match.oversPerInnings,
      status: match.status,
      isSimulated: match.isSimulated,
      teamA: { name: match.teamAName, short: match.teamAShort },
      teamB: { name: match.teamBName, short: match.teamBShort },
      currentCycle: match.currentCycle,
      lastSeq: match.lastSeq,
      lastResult: match.lastResult,
      scoreboard,
      updatedAt: match.updatedAt,
    };
  },

  async getScoreboard(matchId) {
    const match = await this.getMatch(matchId);
    return match.scoreboard;
  },

  async getBalls(matchId, queryParams = {}) {
    await this.getMatch(matchId);
    const limitRaw = Number.parseInt(queryParams.limit, 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 50;

    const afterSeq =
      queryParams.afterSeq !== undefined && queryParams.afterSeq !== ''
        ? Number.parseInt(queryParams.afterSeq, 10)
        : null;
    const beforeSeq =
      queryParams.beforeSeq !== undefined && queryParams.beforeSeq !== ''
        ? Number.parseInt(queryParams.beforeSeq, 10)
        : null;
    const cycle =
      queryParams.cycle !== undefined && queryParams.cycle !== ''
        ? Number.parseInt(queryParams.cycle, 10)
        : null;

    if (afterSeq !== null && (!Number.isInteger(afterSeq) || afterSeq < 0)) {
      throw createHttpError(400, 'INVALID_SEQ', 'afterSeq must be a non-negative integer.');
    }
    if (beforeSeq !== null && (!Number.isInteger(beforeSeq) || beforeSeq < 1)) {
      throw createHttpError(400, 'INVALID_SEQ', 'beforeSeq must be a positive integer.');
    }

    const balls = await ballRepo.getBallsPaginated(matchId, {
      limit,
      afterSeq,
      beforeSeq,
      cycle: Number.isInteger(cycle) && cycle > 0 ? cycle : null,
    });

    const latestBall = await ballRepo.getLatestBall(matchId);
    return {
      matchId,
      balls,
      count: balls.length,
      latestSeq: latestBall ? latestBall.seq : 0,
    };
  },

  async getLatest(matchId) {
    const match = await this.getMatch(matchId);
    const latestBall = await ballRepo.getLatestBall(matchId);
    return {
      matchId: match.id,
      cycle: match.currentCycle,
      latestSeq: match.lastSeq,
      latestBall,
      scoreboard: match.scoreboard,
      lastResult: match.lastResult,
    };
  },

  async getRecentCycles(matchId, limit = 10) {
    await this.getMatch(matchId);
    return matchRepo.getRecentCycles(matchId, Math.min(Math.max(limit, 1), 30));
  },
};
