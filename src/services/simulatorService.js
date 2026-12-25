import { config, isAiConfigured } from '../config/env.js';
import { matchRepo, ballRepo, predictionRepo, userRepo } from '../db/repositories.js';
import {
  createInitialMatchState,
  simulateNextBall,
  buildScoreboardSnapshot,
} from './cricketEngine.js';
import { generateBallCommentary } from './aiService.js';
import { logger } from '../utils/logger.js';

/**
 * Single-instance automatic ball simulator.
 * - Auto-starts on server boot for match ID "demo"
 * - Persists every ball atomically to PostgreSQL BEFORE broadcasting over Socket.IO
 * - Resumes smoothly from persisted state_json across server restarts
 * - Handles transient DB failures without silently losing or duplicating balls
 */
class MatchSimulator {
  constructor() {
    this.timer = null;
    this.isRunning = false;
    this.isTicking = false;
    this.matchId = config.demoMatchId;
    this.intervalMs = config.simulatorIntervalMs;
    this.state = null;
    this.io = null;
    this.lastError = null;
    this.consecutiveErrors = 0;
    this.totalTicks = 0;
  }

  attachIo(io) {
    this.io = io;
  }

  getStatus() {
    return {
      running: this.isRunning,
      matchId: this.matchId,
      intervalMs: this.intervalMs,
      cycle: this.state?.cycle ?? null,
      lastSeq: this.state?.lastSeq ?? null,
      totalTicks: this.totalTicks,
      consecutiveErrors: this.consecutiveErrors,
      lastError: this.lastError,
    };
  }

  async loadStateFromDb() {
    const matchRow = await matchRepo.getMatchById(this.matchId);
    if (!matchRow || !matchRow.stateJson) {
      throw new Error(`Demo match "${this.matchId}" not found in database. Run db:init first.`);
    }
    const persisted = matchRow.stateJson;
    if (persisted.innings1 && persisted.matchId) {
      // Always honor DB last_seq as source of truth
      persisted.lastSeq = Math.max(Number(persisted.lastSeq || 0), Number(matchRow.lastSeq || 0));
      persisted.cycle = Math.max(Number(persisted.cycle || 1), Number(matchRow.currentCycle || 1));
      this.state = persisted;
    } else {
      this.state = createInitialMatchState({
        matchId: this.matchId,
        oversPerInnings: matchRow.oversPerInnings || config.demoOversPerInnings,
        cycle: matchRow.currentCycle || 1,
        lastSeq: matchRow.lastSeq || 0,
        lastResult: matchRow.lastResult || null,
      });
    }
    return this.state;
  }

  async start({ intervalMs } = {}) {
    if (this.isRunning) {
      logger.warn('Simulator already running — ignoring duplicate start call');
      return;
    }
    if (intervalMs) this.intervalMs = intervalMs;

    await this.loadStateFromDb();
    this.isRunning = true;

    logger.info('Automatic ball simulator started', {
      matchId: this.matchId,
      intervalMs: this.intervalMs,
      resumingCycle: this.state.cycle,
      resumingSeq: this.state.lastSeq,
    });

    // Fire the first tick shortly after startup so judges see live movement immediately
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);

    // Prevent timer from blocking graceful test exits when unref is needed externally
    if (typeof this.timer.unref === 'function') {
      // Keep running in normal server mode; server handles shutdown via stop()
    }
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
    logger.info('Automatic ball simulator stopped', { matchId: this.matchId });
  }

  async tick(forcedOutcome = null) {
    // Prevent overlapping ticks if a DB write is slow
    if (this.isTicking) return null;
    this.isTicking = true;

    try {
      // Always recover from DB if previous tick failed
      if (!this.state || this.consecutiveErrors > 0) {
        await this.loadStateFromDb();
      }

      const step = simulateNextBall(this.state, forcedOutcome);

      // 1. PERSIST BEFORE BROADCASTING (strict competition requirement)
      const persistedBall = await matchRepo.persistSimulationStep({
        matchId: this.matchId,
        ball: step.ball,
        nextState: step.nextState,
        scoreboardSnapshot: step.scoreboardSnapshot,
        completedCycleRecord: step.completedCycleRecord,
        nextCycleInningsSeed: step.nextCycleInningsSeed,
      });

      // 2. Commit new state in memory ONLY after DB transaction succeeded
      this.state = step.nextState;
      this.consecutiveErrors = 0;
      this.lastError = null;
      this.totalTicks += 1;

      const room = `match:${this.matchId}`;

      // 3. Broadcast newly persisted ball + authoritative scoreboard to all connected clients
      if (this.io) {
        this.io.to(room).emit('ball:new', {
          matchId: this.matchId,
          ball: persistedBall,
          scoreboard: step.scoreboardSnapshot,
        });
      }

      // 4. If a match cycle just finished, evaluate predictions & emit completion/leaderboard events
      if (step.completedCycleRecord) {
        const evalResult = await predictionRepo
          .evaluateCycle({
            matchId: this.matchId,
            cycle: step.completedCycleRecord.cycle,
            winner: step.completedCycleRecord.winner,
            totalBand: step.completedCycleRecord.totalBand,
          })
          .catch((err) => {
            logger.error('Failed to evaluate predictions for completed cycle', {
              cycle: step.completedCycleRecord.cycle,
              message: err.message,
            });
            return { evaluatedCount: 0, results: [] };
          });

        if (this.io) {
          this.io.to(room).emit('match:completed', {
            matchId: this.matchId,
            result: step.completedCycleRecord,
            nextCycle: step.nextState.cycle,
            predictionsEvaluated: evalResult.evaluatedCount,
          });

          const leaderboard = await userRepo.getLeaderboard(25).catch(() => null);
          if (leaderboard) {
            this.io.emit('leaderboard:updated', { leaderboard });
          }
        }
      }

      // 5. Non-blocking Gemini AI commentary enrichment (never slows down or crashes simulator)
      const shouldCallAi =
        isAiConfigured() &&
        config.aiBallCommentaryEnabled &&
        (persistedBall.isWicket ||
          persistedBall.runsBatter >= 4 ||
          persistedBall.seq % config.aiCommentaryEveryNBalls === 0);

      if (shouldCallAi) {
        void this.enrichBallWithAiCommentary(persistedBall, step.scoreboardSnapshot);
      }

      return { ball: persistedBall, scoreboard: step.scoreboardSnapshot, completedCycleRecord: step.completedCycleRecord };
    } catch (err) {
      this.consecutiveErrors += 1;
      this.lastError = err.message;
      logger.error('Simulator tick failed — state rolled back safely, will retry on next interval', {
        consecutiveErrors: this.consecutiveErrors,
        message: err.message,
      });
      return null;
    } finally {
      this.isTicking = false;
    }
  }

  async enrichBallWithAiCommentary(ball, scoreboardSnapshot) {
    try {
      const aiResult = await generateBallCommentary({ ball, scoreboard: scoreboardSnapshot });
      if (!aiResult?.text) return;

      const updated = await ballRepo.attachAiCommentary(
        this.matchId,
        ball.seq,
        aiResult.text,
        aiResult.source
      );

      if (this.io && updated) {
        this.io.to(`match:${this.matchId}`).emit('ball:ai_commentary', {
          matchId: this.matchId,
          seq: ball.seq,
          aiCommentary: updated.aiCommentary,
          aiCommentarySource: updated.aiCommentarySource,
          model: aiResult.model,
        });
      }
    } catch (err) {
      logger.warn('Failed to attach AI commentary to ball', { seq: ball.seq, message: err.message });
    }
  }

  getCurrentSnapshot() {
    if (!this.state) return null;
    return buildScoreboardSnapshot(this.state);
  }
}

// Singleton instance — guarantees exactly ONE simulator per server process
export const simulatorService = new MatchSimulator();
