import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runLocalModeration,
  generateBallCommentary,
  askTheMatch,
  moderateChatMessage,
  clearAiCache,
} from '../src/services/aiService.js';
import { createInitialMatchState, buildScoreboardSnapshot } from '../src/services/cricketEngine.js';

const baseScoreboard = buildScoreboardSnapshot(
  createInitialMatchState({ matchId: 'demo', oversPerInnings: 5, cycle: 1, lastSeq: 4 })
);

test('local moderation blocks profanity, threats, spam links, and repeated chars', () => {
  assert.equal(runLocalModeration('Great bowling by Solar Strikers!').allowed, true);
  assert.equal(runLocalModeration('Check out https://spam.example.com').allowed, false);
  assert.equal(runLocalModeration('you are an idiot').allowed, false);
  assert.equal(runLocalModeration('aaaaaaaaaaaaa').allowed, false);
});

test('askTheMatch returns explicit AI_NOT_CONFIGURED when GEMINI_API_KEY is missing', async () => {
  clearAiCache();
  const res = await askTheMatch({
    question: 'Who is batting?',
    scoreboard: baseScoreboard,
    recentBalls: [],
  });
  assert.equal(res.ok, false);
  assert.equal(res.configured, false);
  assert.equal(res.code, 'AI_NOT_CONFIGURED');
});

test('askTheMatch calls Gemini SDK cleanly and caches repeat questions', async () => {
  clearAiCache();
  let calls = 0;
  const fakeClient = {
    interactions: {
      async create() {
        calls += 1;
        return { output_text: 'Solar Strikers are currently batting in Cycle 1.' };
      },
    },
  };

  const r1 = await askTheMatch({
    question: 'Who is batting right now?',
    scoreboard: baseScoreboard,
    recentBalls: [],
    customClient: fakeClient,
  });
  const r2 = await askTheMatch({
    question: 'Who is batting right now?',
    scoreboard: baseScoreboard,
    recentBalls: [],
    customClient: fakeClient,
  });

  assert.equal(r1.ok, true);
  assert.equal(r1.source, 'gemini');
  assert.equal(r2.cached, true);
  assert.equal(calls, 1);
});

test('generateBallCommentary sanitizes output and never throws on SDK failure', async () => {
  clearAiCache();
  const okClient = {
    interactions: {
      async create() {
        return { output_text: '<b>Huge six</b> over long-on!' };
      },
    },
  };
  const ball = {
    matchId: 'demo',
    seq: 99,
    cycle: 1,
    inningsNumber: 1,
    displayOver: '1.2',
    batterName: 'Aarav Menon',
    bowlerName: 'Varun Shetty',
    runsTotal: 6,
    extraType: null,
    isWicket: false,
    wicketType: null,
    commentary: 'SIX!',
  };
  const res = await generateBallCommentary({ ball, scoreboard: baseScoreboard, customClient: okClient });
  assert.equal(res.text, 'Huge six over long-on!');

  const brokenClient = {
    interactions: {
      async create() {
        throw new Error('429 quota exceeded');
      },
    },
  };
  const ball2 = { ...ball, seq: 100 };
  const failRes = await generateBallCommentary({ ball: ball2, scoreboard: baseScoreboard, customClient: brokenClient });
  assert.equal(failRes, null);
});

test('moderateChatMessage uses Gemini response when configured', async () => {
  const modClient = {
    interactions: {
      async create() {
        return { output_text: '{"allowed": false, "reason": "Toxic harassment detected"}' };
      },
    },
  };
  const res = await moderateChatMessage('Go away nobody likes you', { customClient: modClient });
  assert.equal(res.allowed, false);
  assert.equal(res.source, 'gemini');
});
