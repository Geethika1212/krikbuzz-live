import { ballRepo, matchRepo } from '../db/repositories.js';
import { logger } from '../utils/logger.js';

/**
 * Registers Socket.IO events for Krikbuzz Live.
 *
 * Stable Event Contract:
 * Client -> Server:
 *   - match:join  { matchId = 'demo', lastSeq = null }  Joins room; sends snapshot & any missed balls if lastSeq provided
 *   - match:sync  { matchId = 'demo', lastSeq = 0 }     Requests missed balls strictly after lastSeq from PostgreSQL
 *   - match:leave { matchId }                           Leaves a match room
 *
 * Server -> Client:
 *   - match:snapshot     { matchId, scoreboard, recentBalls, latestSeq }
 *   - ball:new           { matchId, ball, scoreboard }
 *   - ball:missed        { matchId, afterSeq, balls, latestSeq, scoreboard }
 *   - ball:ai_commentary { matchId, seq, aiCommentary, aiCommentarySource, model }
 *   - match:completed    { matchId, result, nextCycle, predictionsEvaluated }
 *   - chat:new           { matchId, message }
 *   - prediction:updated { matchId, cycle, stats }
 *   - leaderboard:updated { leaderboard }
 *   - match:error        { code, message }
 */
export function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    logger.debug('Socket client connected', { socketId: socket.id });

    socket.on('match:join', async (payload = {}, ack) => {
      try {
        const matchId = typeof payload?.matchId === 'string' && payload.matchId.trim()
          ? payload.matchId.trim()
          : 'demo';
        const hasLastSeq =
          payload?.lastSeq !== undefined &&
          payload?.lastSeq !== null &&
          Number.isInteger(Number(payload.lastSeq)) &&
          Number(payload.lastSeq) >= 0;
        const lastSeq = hasLastSeq ? Number(payload.lastSeq) : null;

        const match = await matchRepo.getMatchById(matchId);
        if (!match) {
          const errPayload = { code: 'MATCH_NOT_FOUND', message: `Match "${matchId}" was not found.` };
          socket.emit('match:error', errPayload);
          if (typeof ack === 'function') ack({ ok: false, error: errPayload });
          return;
        }

        const room = `match:${matchId}`;
        await socket.join(room);

        const scoreboard = match.stateJson?.scoreboard || null;
        const latestSeq = Number(match.lastSeq || 0);

        if (lastSeq !== null) {
          // Reconnecting client: send missed balls strictly in order from persistent storage
          const missedBalls = await ballRepo.getBallsAfterSeq(matchId, lastSeq, 200);
          socket.emit('ball:missed', {
            matchId,
            afterSeq: lastSeq,
            balls: missedBalls,
            latestSeq,
            scoreboard,
          });
          if (typeof ack === 'function') {
            ack({ ok: true, mode: 'sync', recoveredCount: missedBalls.length, latestSeq });
          }
        } else {
          // Fresh client: send current scoreboard snapshot + recent 30 balls
          const recentBalls = await ballRepo.getRecentBalls(matchId, 30);
          socket.emit('match:snapshot', {
            matchId,
            scoreboard,
            recentBalls,
            latestSeq,
          });
          if (typeof ack === 'function') {
            ack({ ok: true, mode: 'snapshot', ballCount: recentBalls.length, latestSeq });
          }
        }
      } catch (err) {
        logger.error('Error handling match:join', { socketId: socket.id, message: err.message });
        const errPayload = { code: 'JOIN_FAILED', message: 'Failed to join match room.' };
        socket.emit('match:error', errPayload);
        if (typeof ack === 'function') ack({ ok: false, error: errPayload });
      }
    });

    socket.on('match:sync', async (payload = {}, ack) => {
      try {
        const matchId = typeof payload?.matchId === 'string' && payload.matchId.trim()
          ? payload.matchId.trim()
          : 'demo';
        const afterSeq = Number(payload?.lastSeq);
        if (!Number.isInteger(afterSeq) || afterSeq < 0) {
          const errPayload = { code: 'INVALID_SEQ', message: 'lastSeq must be a non-negative integer.' };
          socket.emit('match:error', errPayload);
          if (typeof ack === 'function') ack({ ok: false, error: errPayload });
          return;
        }

        const match = await matchRepo.getMatchById(matchId);
        if (!match) {
          const errPayload = { code: 'MATCH_NOT_FOUND', message: `Match "${matchId}" was not found.` };
          socket.emit('match:error', errPayload);
          if (typeof ack === 'function') ack({ ok: false, error: errPayload });
          return;
        }

        const balls = await ballRepo.getBallsAfterSeq(matchId, afterSeq, 200);
        const latestSeq = Number(match.lastSeq || 0);
        const scoreboard = match.stateJson?.scoreboard || null;

        socket.emit('ball:missed', {
          matchId,
          afterSeq,
          balls,
          latestSeq,
          scoreboard,
        });

        if (typeof ack === 'function') {
          ack({ ok: true, recoveredCount: balls.length, latestSeq });
        }
      } catch (err) {
        logger.error('Error handling match:sync', { socketId: socket.id, message: err.message });
        const errPayload = { code: 'SYNC_FAILED', message: 'Failed to synchronize missed balls.' };
        socket.emit('match:error', errPayload);
        if (typeof ack === 'function') ack({ ok: false, error: errPayload });
      }
    });

    socket.on('match:leave', async (payload = {}) => {
      const matchId = typeof payload?.matchId === 'string' ? payload.matchId.trim() : '';
      if (matchId) {
        await socket.leave(`match:${matchId}`);
      }
    });

    socket.on('disconnect', (reason) => {
      logger.debug('Socket client disconnected', { socketId: socket.id, reason });
    });
  });
}
