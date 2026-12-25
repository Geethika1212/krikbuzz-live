import { query, withTransaction } from './pool.js';

/**
 * Centralized repository layer — all SQL queries live here using parameterized queries.
 */

function mapUserPublic(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    points: Number(row.points || 0),
    predictionsMade: Number(row.predictions_made || 0),
    predictionsWon: Number(row.predictions_won || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapBall(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    matchId: row.match_id,
    seq: Number(row.seq),
    cycle: Number(row.cycle),
    inningsNumber: Number(row.innings_number),
    overNum: Number(row.over_num),
    ballInOver: Number(row.ball_in_over),
    displayOver: row.display_over,
    batterName: row.batter_name,
    bowlerName: row.bowler_name,
    runsBatter: Number(row.runs_batter),
    runsExtras: Number(row.runs_extras),
    runsTotal: Number(row.runs_total),
    extraType: row.extra_type || null,
    isLegal: Boolean(row.is_legal),
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type || null,
    dismissedBatter: row.dismissed_batter || null,
    commentary: row.commentary,
    aiCommentary: row.ai_commentary || null,
    aiCommentarySource: row.ai_commentary_source || null,
    scoreboardSnapshot: row.scoreboard_snapshot || null,
    createdAt: row.created_at,
  };
}

function mapMatchRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    format: row.format,
    oversPerInnings: Number(row.overs_per_innings),
    status: row.status,
    isSimulated: Boolean(row.is_simulated),
    teamAName: row.team_a_name,
    teamAShort: row.team_a_short,
    teamBName: row.team_b_name,
    teamBShort: row.team_b_short,
    currentCycle: Number(row.current_cycle),
    lastSeq: Number(row.last_seq),
    lastResult: row.last_result || null,
    stateJson: row.state_json || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPrediction(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    matchId: row.match_id,
    cycle: Number(row.cycle),
    predictedWinner: row.predicted_winner,
    predictedTotalBand: row.predicted_total_band || null,
    status: row.status,
    isWinnerCorrect: row.is_winner_correct,
    isBandCorrect: row.is_band_correct,
    pointsAwarded: Number(row.points_awarded || 0),
    createdAt: row.created_at,
    evaluatedAt: row.evaluated_at,
  };
}

function mapChat(row) {
  if (!row) return null;
  return {
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    message: row.message,
    moderationStatus: row.moderation_status,
    moderationSource: row.moderation_source,
    moderationReason: row.moderation_reason || null,
    createdAt: row.created_at,
  };
}

export const userRepo = {
  async findByEmailOrUsername(email, username) {
    const res = await query(
      `SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) LIMIT 1`,
      [email, username]
    );
    return res.rows[0] || null;
  },

  async findByIdentifier(identifier) {
    const res = await query(
      `SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1) LIMIT 1`,
      [identifier]
    );
    return res.rows[0] || null;
  },

  async findPublicById(id) {
    const res = await query(
      `SELECT id, username, email, display_name, role, points, predictions_made, predictions_won, created_at, updated_at
       FROM users WHERE id = $1`,
      [id]
    );
    return mapUserPublic(res.rows[0]);
  },

  async create({ username, email, passwordHash, displayName }) {
    const res = await query(
      `INSERT INTO users (username, email, password_hash, display_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, email, display_name, role, points, predictions_made, predictions_won, created_at, updated_at`,
      [username, email.toLowerCase(), passwordHash, displayName]
    );
    return mapUserPublic(res.rows[0]);
  },

  async updateDisplayName(userId, displayName) {
    const res = await query(
      `UPDATE users SET display_name = $2, updated_at = NOW()
       WHERE id = $1
       RETURNING id, username, email, display_name, role, points, predictions_made, predictions_won, created_at, updated_at`,
      [userId, displayName]
    );
    return mapUserPublic(res.rows[0]);
  },

  async getLeaderboard(limit = 25) {
    const res = await query(
      `SELECT id, username, display_name, points, predictions_made, predictions_won, created_at
       FROM users
       ORDER BY points DESC, predictions_won DESC, predictions_made DESC, created_at ASC
       LIMIT $1`,
      [limit]
    );
    return res.rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.id,
      username: row.username,
      displayName: row.display_name,
      points: Number(row.points || 0),
      predictionsMade: Number(row.predictions_made || 0),
      predictionsWon: Number(row.predictions_won || 0),
      accuracyPct:
        row.predictions_made > 0
          ? Math.round((Number(row.predictions_won) / Number(row.predictions_made)) * 100)
          : 0,
    }));
  },
};

export const matchRepo = {
  async listMatches() {
    const res = await query(`SELECT * FROM matches ORDER BY (id = 'demo') DESC, created_at DESC`);
    return res.rows.map(mapMatchRow);
  },

  async getMatchById(matchId) {
    const res = await query(`SELECT * FROM matches WHERE id = $1`, [matchId]);
    return mapMatchRow(res.rows[0]);
  },

  async getRecentCycles(matchId, limit = 10) {
    const res = await query(
      `SELECT * FROM match_cycles WHERE match_id = $1 ORDER BY cycle DESC LIMIT $2`,
      [matchId, limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      cycle: Number(r.cycle),
      teamAScore: r.team_a_score,
      teamBScore: r.team_b_score,
      winner: r.winner,
      resultText: r.result_text,
      totalRuns: Number(r.total_runs),
      completedAt: r.completed_at,
    }));
  },

  /**
   * Atomically persists a simulated ball, updates the innings summary,
   * updates the authoritative match state, and records a completed cycle if applicable.
   */
  async persistSimulationStep({
    matchId,
    ball,
    nextState,
    scoreboardSnapshot,
    completedCycleRecord,
    nextCycleInningsSeed,
  }) {
    return withTransaction(async (client) => {
      // Lock match row to prevent duplicate seq numbers across concurrent writes
      await client.query(`SELECT id FROM matches WHERE id = $1 FOR UPDATE`, [matchId]);

      const ballRes = await client.query(
        `INSERT INTO balls (
          match_id, seq, cycle, innings_number, over_num, ball_in_over, display_over,
          batter_name, bowler_name, runs_batter, runs_extras, runs_total,
          extra_type, is_legal, is_wicket, wicket_type, dismissed_batter,
          commentary, scoreboard_snapshot
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19
        )
        RETURNING *`,
        [
          matchId,
          ball.seq,
          ball.cycle,
          ball.inningsNumber,
          ball.overNum,
          ball.ballInOver,
          ball.displayOver,
          ball.batterName,
          ball.bowlerName,
          ball.runsBatter,
          ball.runsExtras,
          ball.runsTotal,
          ball.extraType,
          ball.isLegal,
          ball.isWicket,
          ball.wicketType,
          ball.dismissedBatter,
          ball.commentary,
          JSON.stringify(scoreboardSnapshot),
        ]
      );

      // Upsert innings row for the ball's innings
      const innState = ball.inningsAfter;
      await client.query(
        `INSERT INTO innings (
          match_id, cycle, innings_number, batting_team, bowling_team,
          runs, wickets, legal_balls, extras, wides, no_balls, target, is_completed, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
        ON CONFLICT (match_id, cycle, innings_number) DO UPDATE SET
          runs = EXCLUDED.runs,
          wickets = EXCLUDED.wickets,
          legal_balls = EXCLUDED.legal_balls,
          extras = EXCLUDED.extras,
          wides = EXCLUDED.wides,
          no_balls = EXCLUDED.no_balls,
          target = EXCLUDED.target,
          is_completed = EXCLUDED.is_completed,
          updated_at = NOW()`,
        [
          matchId,
          ball.cycle,
          ball.inningsNumber,
          innState.battingTeam,
          innState.bowlingTeam,
          innState.runs,
          innState.wickets,
          innState.legalBalls,
          innState.extras,
          innState.wides,
          innState.noBalls,
          innState.target,
          innState.isCompleted,
        ]
      );

      // If this ball ended innings 1, seed innings 2 row
      if (ball.startedInnings2) {
        const i2 = ball.startedInnings2;
        await client.query(
          `INSERT INTO innings (
            match_id, cycle, innings_number, batting_team, bowling_team,
            runs, wickets, legal_balls, extras, wides, no_balls, target, is_completed, updated_at
          ) VALUES ($1,$2,2,$3,$4,0,0,0,0,0,0,$5,FALSE,NOW())
          ON CONFLICT (match_id, cycle, innings_number) DO NOTHING`,
          [matchId, ball.cycle, i2.battingTeam, i2.bowlingTeam, i2.target]
        );
      }

      // If this ball completed the match cycle, log result into match_cycles
      if (completedCycleRecord) {
        await client.query(
          `INSERT INTO match_cycles (
            match_id, cycle, team_a_score, team_b_score, winner, result_text, total_runs
          ) VALUES ($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT (match_id, cycle) DO NOTHING`,
          [
            matchId,
            completedCycleRecord.cycle,
            completedCycleRecord.teamAScore,
            completedCycleRecord.teamBScore,
            completedCycleRecord.winner,
            completedCycleRecord.resultText,
            completedCycleRecord.totalRuns,
          ]
        );
      }

      // Seed innings 1 row for next cycle if the match rolled over
      if (nextCycleInningsSeed) {
        await client.query(
          `INSERT INTO innings (
            match_id, cycle, innings_number, batting_team, bowling_team,
            runs, wickets, legal_balls, extras, wides, no_balls, target, is_completed, updated_at
          ) VALUES ($1,$2,1,$3,$4,0,0,0,0,0,0,NULL,FALSE,NOW())
          ON CONFLICT (match_id, cycle, innings_number) DO NOTHING`,
          [
            matchId,
            nextCycleInningsSeed.cycle,
            nextCycleInningsSeed.battingTeam,
            nextCycleInningsSeed.bowlingTeam,
          ]
        );
      }

      // Persist authoritative match state
      await client.query(
        `UPDATE matches SET
          status = $2,
          current_cycle = $3,
          last_seq = $4,
          last_result = $5,
          state_json = $6,
          updated_at = NOW()
        WHERE id = $1`,
        [
          matchId,
          nextState.status,
          nextState.cycle,
          nextState.lastSeq,
          nextState.lastResult ? JSON.stringify(nextState.lastResult) : null,
          JSON.stringify({ ...nextState, scoreboard: scoreboardSnapshot }),
        ]
      );

      return mapBall(ballRes.rows[0]);
    });
  },
};

export const ballRepo = {
  async getBallsAfterSeq(matchId, afterSeq = 0, limit = 150) {
    const res = await query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC
       LIMIT $3`,
      [matchId, afterSeq, limit]
    );
    return res.rows.map(mapBall);
  },

  async getRecentBalls(matchId, limit = 40, cycle = null) {
    if (cycle !== null && Number.isInteger(cycle)) {
      const res = await query(
        `SELECT * FROM (
          SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq DESC LIMIT $3
        ) sub ORDER BY seq ASC`,
        [matchId, cycle, limit]
      );
      return res.rows.map(mapBall);
    }
    const res = await query(
      `SELECT * FROM (
        SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT $2
      ) sub ORDER BY seq ASC`,
      [matchId, limit]
    );
    return res.rows.map(mapBall);
  },

  async getBallsPaginated(matchId, { limit = 50, beforeSeq = null, afterSeq = null, cycle = null } = {}) {
    const params = [matchId];
    let sql = `SELECT * FROM balls WHERE match_id = $1`;

    if (cycle !== null) {
      params.push(cycle);
      sql += ` AND cycle = $${params.length}`;
    }
    if (afterSeq !== null) {
      params.push(afterSeq);
      sql += ` AND seq > $${params.length}`;
      params.push(limit);
      sql += ` ORDER BY seq ASC LIMIT $${params.length}`;
      const res = await query(sql, params);
      return res.rows.map(mapBall);
    }
    if (beforeSeq !== null) {
      params.push(beforeSeq);
      sql += ` AND seq < $${params.length}`;
    }
    params.push(limit);
    sql += ` ORDER BY seq DESC LIMIT $${params.length}`;
    const res = await query(sql, params);
    return res.rows.reverse().map(mapBall);
  },

  async getLatestBall(matchId) {
    const res = await query(
      `SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1`,
      [matchId]
    );
    return mapBall(res.rows[0]);
  },

  async attachAiCommentary(matchId, seq, aiCommentary, source = 'gemini') {
    const res = await query(
      `UPDATE balls
       SET ai_commentary = $3, ai_commentary_source = $4
       WHERE match_id = $1 AND seq = $2
       RETURNING *`,
      [matchId, seq, aiCommentary, source]
    );
    return mapBall(res.rows[0]);
  },
};

export const predictionRepo = {
  async findByUserAndCycle(userId, matchId, cycle) {
    const res = await query(
      `SELECT * FROM predictions WHERE user_id = $1 AND match_id = $2 AND cycle = $3 LIMIT 1`,
      [userId, matchId, cycle]
    );
    return mapPrediction(res.rows[0]);
  },

  async create({ userId, matchId, cycle, predictedWinner, predictedTotalBand }) {
    const res = await query(
      `INSERT INTO predictions (user_id, match_id, cycle, predicted_winner, predicted_total_band)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [userId, matchId, cycle, predictedWinner, predictedTotalBand || null]
    );
    return mapPrediction(res.rows[0]);
  },

  async getUserPredictions(userId, limit = 25) {
    const res = await query(
      `SELECT * FROM predictions WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return res.rows.map(mapPrediction);
  },

  async getCycleStats(matchId, cycle) {
    const res = await query(
      `SELECT predicted_winner, COUNT(*)::int AS count
       FROM predictions
       WHERE match_id = $1 AND cycle = $2
       GROUP BY predicted_winner`,
      [matchId, cycle]
    );
    const totalRes = await query(
      `SELECT COUNT(*)::int AS total FROM predictions WHERE match_id = $1 AND cycle = $2`,
      [matchId, cycle]
    );
    return {
      total: Number(totalRes.rows[0]?.total || 0),
      byWinner: res.rows.reduce((acc, row) => {
        acc[row.predicted_winner] = Number(row.count);
        return acc;
      }, {}),
    };
  },

  /**
   * Evaluates all pending predictions for a completed cycle inside one transaction.
   * Scoring rules:
   * - Correct match winner (or TIE): +10 points
   * - Correct match total runs band (optional): +5 bonus points
   */
  async evaluateCycle({ matchId, cycle, winner, totalBand }) {
    return withTransaction(async (client) => {
      const pendingRes = await client.query(
        `SELECT * FROM predictions
         WHERE match_id = $1 AND cycle = $2 AND status = 'PENDING'
         FOR UPDATE`,
        [matchId, cycle]
      );

      if (pendingRes.rowCount === 0) {
        return { evaluatedCount: 0, results: [] };
      }

      const results = [];
      for (const pred of pendingRes.rows) {
        const isWinnerCorrect = pred.predicted_winner === winner;
        const isBandCorrect = pred.predicted_total_band
          ? pred.predicted_total_band === totalBand
          : null;
        const pointsAwarded =
          (isWinnerCorrect ? 10 : 0) + (isBandCorrect === true ? 5 : 0);

        await client.query(
          `UPDATE predictions
           SET status = 'EVALUATED',
               is_winner_correct = $2,
               is_band_correct = $3,
               points_awarded = $4,
               evaluated_at = NOW()
           WHERE id = $1`,
          [pred.id, isWinnerCorrect, isBandCorrect, pointsAwarded]
        );

        await client.query(
          `UPDATE users
           SET points = points + $2,
               predictions_made = predictions_made + 1,
               predictions_won = predictions_won + $3,
               updated_at = NOW()
           WHERE id = $1`,
          [pred.user_id, pointsAwarded, isWinnerCorrect ? 1 : 0]
        );

        results.push({
          predictionId: pred.id,
          userId: pred.user_id,
          isWinnerCorrect,
          isBandCorrect,
          pointsAwarded,
        });
      }

      return { evaluatedCount: results.length, results };
    });
  },
};

export const chatRepo = {
  async createMessage({
    matchId,
    userId,
    username,
    displayName,
    message,
    moderationStatus,
    moderationSource,
    moderationReason,
  }) {
    const res = await query(
      `INSERT INTO chat_messages (
        match_id, user_id, username, display_name, message,
        moderation_status, moderation_source, moderation_reason
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      RETURNING *`,
      [
        matchId,
        userId,
        username,
        displayName,
        message,
        moderationStatus,
        moderationSource,
        moderationReason || null,
      ]
    );
    return mapChat(res.rows[0]);
  },

  async getRecentApproved(matchId, limit = 50) {
    const res = await query(
      `SELECT * FROM (
        SELECT * FROM chat_messages
        WHERE match_id = $1 AND moderation_status = 'APPROVED'
        ORDER BY created_at DESC, id DESC
        LIMIT $2
      ) sub ORDER BY created_at ASC, id ASC`,
      [matchId, limit]
    );
    return res.rows.map(mapChat);
  },

  async countRecentByUser(userId, seconds = 10) {
    const res = await query(
      `SELECT COUNT(*)::int AS count FROM chat_messages
       WHERE user_id = $1 AND created_at >= NOW() - ($2 || ' seconds')::interval`,
      [userId, String(seconds)]
    );
    return Number(res.rows[0]?.count || 0);
  },
};
