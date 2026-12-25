import bcrypt from 'bcryptjs';
import { config } from '../config/env.js';
import { query, withTransaction } from './pool.js';
import { logger } from '../utils/logger.js';
import { createInitialMatchState, buildScoreboardSnapshot, TEAM_A, TEAM_B } from '../services/cricketEngine.js';

/**
 * Idempotent PostgreSQL schema creation + initial demo match seed.
 * Safe to run on every server startup without wiping existing data.
 */
export async function initDatabase() {
  await withTransaction(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(32) NOT NULL UNIQUE,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name VARCHAR(60) NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'user',
        points INTEGER NOT NULL DEFAULT 0,
        predictions_made INTEGER NOT NULL DEFAULT 0,
        predictions_won INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS matches (
        id VARCHAR(64) PRIMARY KEY,
        title VARCHAR(160) NOT NULL,
        format VARCHAR(32) NOT NULL DEFAULT 'T5 Showcase',
        overs_per_innings INTEGER NOT NULL DEFAULT 5,
        status VARCHAR(24) NOT NULL DEFAULT 'LIVE',
        is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
        team_a_name VARCHAR(80) NOT NULL,
        team_a_short VARCHAR(10) NOT NULL,
        team_b_name VARCHAR(80) NOT NULL,
        team_b_short VARCHAR(10) NOT NULL,
        current_cycle INTEGER NOT NULL DEFAULT 1,
        last_seq BIGINT NOT NULL DEFAULT 0,
        last_result JSONB,
        state_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS innings (
        id SERIAL PRIMARY KEY,
        match_id VARCHAR(64) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        cycle INTEGER NOT NULL,
        innings_number INTEGER NOT NULL CHECK (innings_number IN (1, 2)),
        batting_team VARCHAR(10) NOT NULL,
        bowling_team VARCHAR(10) NOT NULL,
        runs INTEGER NOT NULL DEFAULT 0,
        wickets INTEGER NOT NULL DEFAULT 0,
        legal_balls INTEGER NOT NULL DEFAULT 0,
        extras INTEGER NOT NULL DEFAULT 0,
        wides INTEGER NOT NULL DEFAULT 0,
        no_balls INTEGER NOT NULL DEFAULT 0,
        target INTEGER,
        is_completed BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (match_id, cycle, innings_number)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS balls (
        id BIGSERIAL PRIMARY KEY,
        match_id VARCHAR(64) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seq BIGINT NOT NULL,
        cycle INTEGER NOT NULL,
        innings_number INTEGER NOT NULL CHECK (innings_number IN (1, 2)),
        over_num INTEGER NOT NULL,
        ball_in_over INTEGER NOT NULL,
        display_over VARCHAR(16) NOT NULL,
        batter_name VARCHAR(80) NOT NULL,
        bowler_name VARCHAR(80) NOT NULL,
        runs_batter INTEGER NOT NULL DEFAULT 0,
        runs_extras INTEGER NOT NULL DEFAULT 0,
        runs_total INTEGER NOT NULL DEFAULT 0,
        extra_type VARCHAR(10),
        is_legal BOOLEAN NOT NULL DEFAULT TRUE,
        is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
        wicket_type VARCHAR(40),
        dismissed_batter VARCHAR(80),
        commentary TEXT NOT NULL,
        ai_commentary TEXT,
        ai_commentary_source VARCHAR(24),
        scoreboard_snapshot JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (match_id, seq)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS match_cycles (
        id SERIAL PRIMARY KEY,
        match_id VARCHAR(64) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        cycle INTEGER NOT NULL,
        team_a_score VARCHAR(32) NOT NULL,
        team_b_score VARCHAR(32) NOT NULL,
        winner VARCHAR(16) NOT NULL,
        result_text TEXT NOT NULL,
        total_runs INTEGER NOT NULL DEFAULT 0,
        completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (match_id, cycle)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS predictions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        match_id VARCHAR(64) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        cycle INTEGER NOT NULL,
        predicted_winner VARCHAR(16) NOT NULL,
        predicted_total_band VARCHAR(24),
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'EVALUATED')),
        is_winner_correct BOOLEAN,
        is_band_correct BOOLEAN,
        points_awarded INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        evaluated_at TIMESTAMPTZ,
        UNIQUE (user_id, match_id, cycle)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS chat_messages (
        id SERIAL PRIMARY KEY,
        match_id VARCHAR(64) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        username VARCHAR(32) NOT NULL,
        display_name VARCHAR(60) NOT NULL,
        message TEXT NOT NULL,
        moderation_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED' CHECK (moderation_status IN ('APPROVED', 'BLOCKED')),
        moderation_source VARCHAR(20) NOT NULL DEFAULT 'local',
        moderation_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // Indexes for fast ball history, missed-ball recovery, leaderboard, predictions, and chat queries
    await client.query(`CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq ASC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_balls_match_cycle_seq ON balls (match_id, cycle, seq DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_predictions_match_cycle ON predictions (match_id, cycle);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_predictions_user_created ON predictions (user_id, created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_chat_match_approved ON chat_messages (match_id, moderation_status, created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_users_leaderboard ON users (points DESC, predictions_won DESC, created_at ASC);`);

    // Seed the mandatory always-live demo match (id = "demo") if missing
    const demoId = config.demoMatchId;
    const existing = await client.query('SELECT id FROM matches WHERE id = $1', [demoId]);
    if (existing.rowCount === 0) {
      const initialState = createInitialMatchState({
        matchId: demoId,
        oversPerInnings: config.demoOversPerInnings,
        cycle: 1,
        lastSeq: 0,
        lastResult: null,
      });

      const snapshot = buildScoreboardSnapshot(initialState);

      await client.query(
        `INSERT INTO matches (
          id, title, format, overs_per_innings, status, is_simulated,
          team_a_name, team_a_short, team_b_name, team_b_short,
          current_cycle, last_seq, last_result, state_json
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          demoId,
          `${TEAM_A.name} vs ${TEAM_B.name} (Simulated Demo)`,
          `T${config.demoOversPerInnings} Showcase`,
          config.demoOversPerInnings,
          'LIVE',
          true,
          TEAM_A.name,
          TEAM_A.short,
          TEAM_B.name,
          TEAM_B.short,
          1,
          0,
          null,
          JSON.stringify({ ...initialState, scoreboard: snapshot }),
        ]
      );

      await client.query(
        `INSERT INTO innings (
          match_id, cycle, innings_number, batting_team, bowling_team,
          runs, wickets, legal_balls, extras, wides, no_balls, target, is_completed
        ) VALUES ($1, $2, 1, $3, $4, 0, 0, 0, 0, 0, 0, NULL, FALSE)
        ON CONFLICT (match_id, cycle, innings_number) DO NOTHING`,
        [demoId, 1, TEAM_A.short, TEAM_B.short]
      );

      logger.info(`Seeded demo match "${demoId}" (T${config.demoOversPerInnings} Showcase)`);
    }
  });

  // Optionally seed a demo user if explicitly enabled via environment variables
  if (config.seedDemoUser && config.demoUserPassword) {
    const existingUser = await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [
      config.demoUserEmail,
    ]);
    if (existingUser.rowCount === 0) {
      const hash = await bcrypt.hash(config.demoUserPassword, 10);
      await query(
        `INSERT INTO users (username, email, password_hash, display_name)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [config.demoUserUsername, config.demoUserEmail.toLowerCase(), hash, 'Demo Fan']
      );
      logger.info('Seeded optional demo user account', { username: config.demoUserUsername });
    }
  }

  logger.info('Database schema verified and ready');
}
