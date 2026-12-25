import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialMatchState,
  simulateNextBall,
  buildScoreboardSnapshot,
  formatOvers,
  calcRunRate,
  calcStrikeRate,
  classifyTotalBand,
} from '../src/services/cricketEngine.js';

const outcomes = {
  DOT: { type: 'DOT', runsBatter: 0, runsExtras: 0, extraType: null, isLegal: true, isWicket: false },
  ONE: { type: 'SINGLE', runsBatter: 1, runsExtras: 0, extraType: null, isLegal: true, isWicket: false },
  TWO: { type: 'DOUBLE', runsBatter: 2, runsExtras: 0, extraType: null, isLegal: true, isWicket: false },
  FOUR: { type: 'FOUR', runsBatter: 4, runsExtras: 0, extraType: null, isLegal: true, isWicket: false },
  SIX: { type: 'SIX', runsBatter: 6, runsExtras: 0, extraType: null, isLegal: true, isWicket: false },
  WIDE: { type: 'WIDE', runsBatter: 0, runsExtras: 1, extraType: 'WD', isLegal: false, isWicket: false },
  NB: { type: 'NO_BALL', runsBatter: 0, runsExtras: 1, extraType: 'NB', isLegal: false, isWicket: false },
  NB_ONE: { type: 'NO_BALL', runsBatter: 1, runsExtras: 1, extraType: 'NB', isLegal: false, isWicket: false },
  WICKET: {
    type: 'WICKET',
    runsBatter: 0,
    runsExtras: 0,
    extraType: null,
    isLegal: true,
    isWicket: true,
    wicketType: 'Bowled',
  },
};

test('formatOvers, calcRunRate, calcStrikeRate, and classifyTotalBand calculate accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(14), '2.2');
  assert.equal(calcRunRate(12, 6), 12);
  assert.equal(calcRunRate(10, 0), 0);
  assert.equal(calcStrikeRate(15, 10), 150);
  assert.equal(classifyTotalBand(60), 'UNDER_75');
  assert.equal(classifyTotalBand(80), '75_TO_95');
  assert.equal(classifyTotalBand(110), 'OVER_95');
});

test('wides and no-balls add extras and do NOT increment legal ball count', () => {
  let state = createInitialMatchState({ matchId: 'demo', oversPerInnings: 2, cycle: 1 });
  const initialBowler = state.innings1.currentBowler;

  const s1 = simulateNextBall(state, outcomes.WIDE);
  assert.equal(s1.ball.isLegal, false);
  assert.equal(s1.ball.runsExtras, 1);
  assert.equal(s1.nextState.innings1.runs, 1);
  assert.equal(s1.nextState.innings1.legalBalls, 0);
  assert.equal(s1.nextState.innings1.wides, 1);
  assert.equal(s1.nextState.innings1.bowlingStats[initialBowler].legalBalls, 0);
  assert.equal(s1.nextState.innings1.bowlingStats[initialBowler].runs, 1);

  const s2 = simulateNextBall(s1.nextState, outcomes.NB_ONE);
  assert.equal(s2.ball.isLegal, false);
  assert.equal(s2.nextState.innings1.runs, 3);
  assert.equal(s2.nextState.innings1.legalBalls, 0);
  assert.equal(s2.nextState.innings1.noBalls, 1);
  assert.equal(s2.nextState.innings1.extras, 2);
});

test('strike rotates on odd runs and swaps at end of over with bowler change', () => {
  let state = createInitialMatchState({ matchId: 'demo', oversPerInnings: 2, cycle: 1 });
  const batterA = state.innings1.striker;
  const batterB = state.innings1.nonStriker;
  const bowler1 = state.innings1.currentBowler;

  // Ball 1: single -> batters swap
  state = simulateNextBall(state, outcomes.ONE).nextState;
  assert.equal(state.innings1.striker, batterB);
  assert.equal(state.innings1.nonStriker, batterA);

  // Balls 2-6: dots -> end of over swaps strike back to batterA and changes bowler
  for (let i = 0; i < 5; i += 1) {
    state = simulateNextBall(state, outcomes.DOT).nextState;
  }
  assert.equal(state.innings1.legalBalls, 6);
  assert.equal(state.innings1.striker, batterA);
  assert.notEqual(state.innings1.currentBowler, bowler1);
});

test('wickets increment wickets, record dismissal, and bring in next batter', () => {
  let state = createInitialMatchState({ matchId: 'demo', oversPerInnings: 2, cycle: 1 });
  const opener = state.innings1.striker;
  const step = simulateNextBall(state, outcomes.WICKET);
  assert.equal(step.ball.isWicket, true);
  assert.equal(step.ball.dismissedBatter, opener);
  assert.equal(step.nextState.innings1.wickets, 1);
  assert.equal(step.nextState.innings1.battingStats[opener].isOut, true);
  assert.notEqual(step.nextState.innings1.striker, opener);
});

test('innings transition sets target & RRR, and match completion loops cleanly to next cycle', () => {
  let state = createInitialMatchState({ matchId: 'demo', oversPerInnings: 1, cycle: 1 });
  // Complete innings 1 (6 balls of FOUR = 24 runs, target = 25)
  let step;
  for (let i = 0; i < 6; i += 1) {
    step = simulateNextBall(state, outcomes.FOUR);
    state = step.nextState;
  }
  assert.equal(state.currentInnings, 2);
  assert.equal(state.innings2.target, 25);
  assert.equal(step.ball.startedInnings2.bowlingTeam, 'SLR');

  const snapMid = buildScoreboardSnapshot(state);
  assert.equal(snapMid.inningsSummary.target, 25);
  assert.equal(snapMid.inningsSummary.requiredRunRate, 25);

  // Chase target in 5 balls: 4 sixes (24) + 1 four (28 >= 25)
  for (let i = 0; i < 4; i += 1) {
    step = simulateNextBall(state, outcomes.SIX);
    state = step.nextState;
  }
  const winStep = simulateNextBall(state, outcomes.FOUR);
  assert.ok(winStep.completedCycleRecord);
  assert.equal(winStep.completedCycleRecord.cycle, 1);
  assert.equal(winStep.completedCycleRecord.winner, 'MTK');
  assert.equal(winStep.nextState.cycle, 2);
  assert.equal(winStep.nextState.currentInnings, 1);
  assert.equal(winStep.nextState.lastSeq, 11); // monotonic seq preserved across cycle rollover!
  assert.equal(winStep.nextCycleInningsSeed.cycle, 2);
});
