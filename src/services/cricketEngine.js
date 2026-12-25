/**
 * Pure, deterministic-capable Cricket Simulation Engine for Krikbuzz Live.
 * Contains zero database or network calls so it is easy to test and explain.
 */

export const TEAM_A = {
  name: 'Solar Strikers',
  short: 'SLR',
  players: [
    'Aarav Menon',
    'Rohan Kulkarni',
    'Vihaan Desai',
    'Kabir Sharma',
    'Devansh Patel',
    'Nikhil Rao',
    'Siddharth Nair',
    'Arjun Verma',
    'Pranav Joshi',
    'Ritik Malhotra',
    'Yashwanth Iyer',
  ],
  bowlers: ['Yashwanth Iyer', 'Ritik Malhotra', 'Pranav Joshi', 'Arjun Verma', 'Siddharth Nair'],
};

export const TEAM_B = {
  name: 'Metro Knights',
  short: 'MTK',
  players: [
    'Ishaan Kapoor',
    'Liam Brooks',
    'Zain Qureshi',
    'Samir Bose',
    'Toby Fletcher',
    'Harshvardhan Gill',
    'Karan Bhatia',
    'Noah Fernando',
    'Deepak Chawla',
    'Omar Siddiqui',
    'Varun Shetty',
  ],
  bowlers: ['Varun Shetty', 'Omar Siddiqui', 'Deepak Chawla', 'Noah Fernando', 'Karan Bhatia'],
};

export const TEAMS_BY_SHORT = {
  [TEAM_A.short]: TEAM_A,
  [TEAM_B.short]: TEAM_B,
};

export const TOTAL_BANDS = {
  UNDER_75: { key: 'UNDER_75', label: 'Under 75 total runs' },
  '75_TO_95': { key: '75_TO_95', label: '75–95 total runs' },
  OVER_95: { key: 'OVER_95', label: 'Over 95 total runs' },
};

export function classifyTotalBand(totalRuns) {
  if (totalRuns < 75) return 'UNDER_75';
  if (totalRuns <= 95) return '75_TO_95';
  return 'OVER_95';
}

export function formatOvers(legalBalls) {
  const safe = Math.max(0, Number(legalBalls) || 0);
  const completedOvers = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${completedOvers}.${balls}`;
}

export function calcRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calcStrikeRate(runs, balls) {
  if (!balls || balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(1));
}

function createInningsState(battingTeamObj, bowlingTeamObj, target = null) {
  const battingStats = {};
  for (const name of battingTeamObj.players) {
    battingStats[name] = {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissal: null,
    };
  }

  const bowlingStats = {};
  for (const name of bowlingTeamObj.bowlers) {
    bowlingStats[name] = {
      name,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
    };
  }

  return {
    battingTeam: battingTeamObj.short,
    battingTeamName: battingTeamObj.name,
    bowlingTeam: bowlingTeamObj.short,
    bowlingTeamName: bowlingTeamObj.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    wides: 0,
    noBalls: 0,
    target,
    isCompleted: false,
    striker: battingTeamObj.players[0],
    nonStriker: battingTeamObj.players[1],
    nextBatterIndex: 2,
    currentBowlerIndex: 0,
    currentBowler: bowlingTeamObj.bowlers[0],
    battingStats,
    bowlingStats,
    recentBalls: [],
  };
}

/**
 * Creates a brand-new match cycle state (default: Solar Strikers bat first).
 */
export function createInitialMatchState({
  matchId = 'demo',
  oversPerInnings = 5,
  cycle = 1,
  lastSeq = 0,
  lastResult = null,
}) {
  // Alternate who bats first each cycle for variety
  const teamABatsFirst = cycle % 2 === 1;
  const firstBat = teamABatsFirst ? TEAM_A : TEAM_B;
  const firstBowl = teamABatsFirst ? TEAM_B : TEAM_A;

  return {
    matchId,
    title: `${TEAM_A.name} vs ${TEAM_B.name} (Simulated Demo)`,
    format: `T${oversPerInnings} Showcase`,
    oversPerInnings,
    isSimulated: true,
    status: 'LIVE',
    cycle,
    lastSeq,
    currentInnings: 1,
    innings1: createInningsState(firstBat, firstBowl, null),
    innings2: null,
    lastResult,
    updatedAt: new Date().toISOString(),
  };
}

const WICKET_TYPES = ['Bowled', 'Caught at mid-off', 'LBW', 'Caught behind', 'Caught at deep square'];

const COMMENTARY_TEMPLATES = {
  DOT: [
    '{bowler} hits a tight length, {batter} defends solidly back down the pitch.',
    'Good dot ball! {batter} looks to punch through cover but finds the fielder.',
    'Sharp seam movement from {bowler}, {batter} leaves it alone.',
  ],
  SINGLE: [
    '{batter} nudges it into the gap at mid-wicket for a quick single.',
    'Smart rotation of strike — {batter} tucks {bowler} toward fine leg for 1.',
    'Worked down to long-on by {batter}, comfortable single.',
  ],
  DOUBLE: [
    'Crisp placement by {batter} through deep backward square, they sprint back for 2!',
    '{batter} drives past extra cover and picks up a brace.',
  ],
  TRIPLE: [
    'Superb running! {batter} threads the gap in the deep and they come back for 3.',
  ],
  FOUR: [
    'FOUR! {batter} leans into a glorious cover drive off {bowler} and races to the rope!',
    'Smacked! {batter} pulls {bowler} fiercely behind square for a boundary!',
    'Edged and safe — races past third man for FOUR!',
  ],
  SIX: [
    'SIX! Huge strike from {batter}! Launched clean over long-on off {bowler}!',
    'MASSIVE SIX! {batter} picks the slower ball early and sends it into the stands!',
  ],
  WIDE: [
    'WIDE! {bowler} drifts down leg side — 1 extra run, ball to be re-bowled.',
    'Called WIDE outside off stump. Extra run conceded.',
  ],
  NO_BALL: [
    'NO BALL! {bowler} oversteps the popping crease! Free extra run and re-bowl coming up.',
  ],
  WICKET: [
    'WICKET! {wicketType}! {bowler} strikes and sends {batter} back to the dugout!',
    'OUT! Huge breakthrough for {bowlingTeam}! {batter} departs ({wicketType}).',
  ],
};

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function renderTemplate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

/**
 * Generates a realistic cricket delivery outcome using weighted probabilities.
 * Pass a custom rng (() => number in [0,1)) in tests for deterministic behavior.
 */
export function rollDeliveryOutcome(rng = Math.random) {
  const r = rng();
  // Weighted probabilities (sum = 1.0) tuned for exciting T5 match action
  if (r < 0.24) return { type: 'DOT', runsBatter: 0, runsExtras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.52) return { type: 'SINGLE', runsBatter: 1, runsExtras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.65) return { type: 'DOUBLE', runsBatter: 2, runsExtras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.68) return { type: 'TRIPLE', runsBatter: 3, runsExtras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.81) return { type: 'FOUR', runsBatter: 4, runsExtras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.88) return { type: 'SIX', runsBatter: 6, runsExtras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.92) return { type: 'WIDE', runsBatter: 0, runsExtras: 1, extraType: 'WD', isLegal: false, isWicket: false };
  if (r < 0.95) {
    // On a no-ball, batter sometimes also scores off the bat
    const bonusBat = rng() < 0.35 ? 1 : 0;
    return { type: 'NO_BALL', runsBatter: bonusBat, runsExtras: 1, extraType: 'NB', isLegal: false, isWicket: false };
  }
  const wicketType = pick(WICKET_TYPES, rng);
  return { type: 'WICKET', runsBatter: 0, runsExtras: 0, extraType: null, isLegal: true, isWicket: true, wicketType };
}

function getActiveInnings(state) {
  return state.currentInnings === 1 ? state.innings1 : state.innings2;
}

function formatTeamScore(innings) {
  if (!innings) return 'Yet to bat';
  return `${innings.runs}/${innings.wickets} (${formatOvers(innings.legalBalls)})`;
}

/**
 * Produces a clean frontend-ready scoreboard snapshot from the internal engine state.
 */
export function buildScoreboardSnapshot(state) {
  const active = getActiveInnings(state);
  const maxLegalBalls = state.oversPerInnings * 6;
  const inn1 = state.innings1;
  const inn2 = state.innings2;

  const teamAInnings = inn1.battingTeam === TEAM_A.short ? inn1 : inn2;
  const teamBInnings = inn1.battingTeam === TEAM_B.short ? inn1 : inn2;

  const strikerStats = active?.striker ? active.battingStats[active.striker] : null;
  const nonStrikerStats = active?.nonStriker ? active.battingStats[active.nonStriker] : null;
  const bowlerStats = active?.currentBowler ? active.bowlingStats[active.currentBowler] : null;

  const target = state.currentInnings === 2 && inn2 ? inn2.target : null;
  const remainingBalls = active ? Math.max(0, maxLegalBalls - active.legalBalls) : 0;
  const runsNeeded = target !== null && active ? Math.max(0, target - active.runs) : null;
  const requiredRunRate =
    target !== null && remainingBalls > 0 && runsNeeded > 0
      ? calcRunRate(runsNeeded, remainingBalls)
      : target !== null && runsNeeded === 0
      ? 0
      : null;

  const battersOnCrease = [strikerStats, nonStrikerStats]
    .filter(Boolean)
    .map((b, idx) => ({
      name: b.name,
      onStrike: idx === 0,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: calcStrikeRate(b.runs, b.balls),
    }));

  const currentBowler = bowlerStats
    ? {
        name: bowlerStats.name,
        overs: formatOvers(bowlerStats.legalBalls),
        legalBalls: bowlerStats.legalBalls,
        runs: bowlerStats.runs,
        wickets: bowlerStats.wickets,
        wides: bowlerStats.wides,
        noBalls: bowlerStats.noBalls,
        economy: calcRunRate(bowlerStats.runs, bowlerStats.legalBalls),
      }
    : null;

  const battingSummary = active
    ? Object.values(active.battingStats)
        .filter((b) => b.balls > 0 || b.isOut || b.name === active.striker || b.name === active.nonStriker)
        .map((b) => ({
          name: b.name,
          runs: b.runs,
          balls: b.balls,
          fours: b.fours,
          sixes: b.sixes,
          strikeRate: calcStrikeRate(b.runs, b.balls),
          isOut: b.isOut,
          dismissal: b.dismissal,
          onCrease: b.name === active.striker || b.name === active.nonStriker,
        }))
    : [];

  const bowlingSummary = active
    ? Object.values(active.bowlingStats)
        .filter((b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0 || b.name === active.currentBowler)
        .map((b) => ({
          name: b.name,
          overs: formatOvers(b.legalBalls),
          runs: b.runs,
          wickets: b.wickets,
          wides: b.wides,
          noBalls: b.noBalls,
          economy: calcRunRate(b.runs, b.legalBalls),
        }))
    : [];

  return {
    matchId: state.matchId,
    title: state.title,
    format: state.format,
    oversPerInnings: state.oversPerInnings,
    status: state.status,
    isSimulated: true,
    cycle: state.cycle,
    lastSeq: state.lastSeq,
    currentInnings: state.currentInnings,
    teams: {
      teamA: {
        name: TEAM_A.name,
        short: TEAM_A.short,
        runs: teamAInnings ? teamAInnings.runs : 0,
        wickets: teamAInnings ? teamAInnings.wickets : 0,
        overs: teamAInnings ? formatOvers(teamAInnings.legalBalls) : '0.0',
        scoreText: formatTeamScore(teamAInnings),
        hasBatted: Boolean(teamAInnings),
        isBattingNow: active?.battingTeam === TEAM_A.short,
      },
      teamB: {
        name: TEAM_B.name,
        short: TEAM_B.short,
        runs: teamBInnings ? teamBInnings.runs : 0,
        wickets: teamBInnings ? teamBInnings.wickets : 0,
        overs: teamBInnings ? formatOvers(teamBInnings.legalBalls) : '0.0',
        scoreText: formatTeamScore(teamBInnings),
        hasBatted: Boolean(teamBInnings),
        isBattingNow: active?.battingTeam === TEAM_B.short,
      },
    },
    inningsSummary: {
      battingTeam: active.battingTeam,
      battingTeamName: active.battingTeamName,
      bowlingTeam: active.bowlingTeam,
      bowlingTeamName: active.bowlingTeamName,
      runs: active.runs,
      wickets: active.wickets,
      legalBalls: active.legalBalls,
      maxLegalBalls,
      overs: formatOvers(active.legalBalls),
      extras: active.extras,
      wides: active.wides,
      noBalls: active.noBalls,
      runRate: calcRunRate(active.runs, active.legalBalls),
      target,
      runsNeeded,
      remainingBalls,
      requiredRunRate,
    },
    batters: battersOnCrease,
    bowler: currentBowler,
    recentDeliveries: active.recentBalls.slice(-12),
    battingCard: battingSummary,
    bowlingCard: bowlingSummary,
    lastResult: state.lastResult || null,
    updatedAt: state.updatedAt,
  };
}

/**
 * Advances the simulation by exactly ONE delivery (legal or extra).
 * Pure function: clones state, applies strict cricket rules, returns:
 *   { ball, nextState, scoreboardSnapshot, completedCycleRecord, nextCycleInningsSeed }
 */
export function simulateNextBall(currentState, forcedOutcome = null, rng = Math.random) {
  // Deep clone to keep function side-effect free
  const state = structuredClone(currentState);
  const outcome = forcedOutcome || rollDeliveryOutcome(rng);
  const active = getActiveInnings(state);
  const battingTeamObj = TEAMS_BY_SHORT[active.battingTeam];
  const bowlingTeamObj = TEAMS_BY_SHORT[active.bowlingTeam];
  const maxLegalBalls = state.oversPerInnings * 6;

  const seq = Number(state.lastSeq) + 1;
  state.lastSeq = seq;
  const nowIso = new Date().toISOString();
  state.updatedAt = nowIso;

  const batterName = active.striker;
  const bowlerName = active.currentBowler;
  const batterStats = active.battingStats[batterName];
  const bowlerStats = active.bowlingStats[bowlerName];

  const runsBatter = outcome.runsBatter || 0;
  const runsExtras = outcome.runsExtras || 0;
  const runsTotal = runsBatter + runsExtras;
  const isLegal = Boolean(outcome.isLegal);
  const isWicket = Boolean(outcome.isWicket) && isLegal;

  // Compute over.ball label BEFORE incrementing legalBalls (for extra, show current ball label)
  const overNum = Math.floor(active.legalBalls / 6);
  const ballInOver = isLegal ? (active.legalBalls % 6) + 1 : active.legalBalls % 6;
  const displayOver = isLegal ? `${overNum}.${ballInOver}` : `${overNum}.${ballInOver}+`;

  // Update innings & player statistics strictly following cricket rules
  active.runs += runsTotal;
  active.extras += runsExtras;
  bowlerStats.runs += runsTotal;

  if (outcome.extraType === 'WD') {
    active.wides += 1;
    bowlerStats.wides += 1;
  } else if (outcome.extraType === 'NB') {
    active.noBalls += 1;
    bowlerStats.noBalls += 1;
    // On a no-ball, batter is credited with a ball faced and any runs off bat
    batterStats.balls += 1;
    batterStats.runs += runsBatter;
    if (runsBatter === 4) batterStats.fours += 1;
    if (runsBatter === 6) batterStats.sixes += 1;
  }

  let dismissedBatter = null;
  if (isLegal) {
    active.legalBalls += 1;
    bowlerStats.legalBalls += 1;
    batterStats.balls += 1;
    batterStats.runs += runsBatter;
    if (runsBatter === 4) batterStats.fours += 1;
    if (runsBatter === 6) batterStats.sixes += 1;
  }

  if (isWicket) {
    active.wickets += 1;
    bowlerStats.wickets += 1;
    batterStats.isOut = true;
    batterStats.dismissal = outcome.wicketType || 'Out';
    dismissedBatter = batterName;
  }

  // Build concise ball label chip for UI recent deliveries
  const chipLabel = isWicket
    ? 'W'
    : outcome.extraType === 'WD'
    ? 'WD'
    : outcome.extraType === 'NB'
    ? runsBatter > 0
      ? `NB+${runsBatter}`
      : 'NB'
    : String(runsTotal);

  active.recentBalls.push({
    seq,
    displayOver,
    label: chipLabel,
    runsTotal,
    isWicket,
    extraType: outcome.extraType || null,
  });
  if (active.recentBalls.length > 20) {
    active.recentBalls = active.recentBalls.slice(-20);
  }

  // Build natural simulated commentary
  const templateList = COMMENTARY_TEMPLATES[outcome.type] || COMMENTARY_TEMPLATES.DOT;
  let commentary = renderTemplate(pick(templateList, rng), {
    batter: batterName,
    bowler: bowlerName,
    bowlingTeam: active.bowlingTeam,
    wicketType: outcome.wicketType || 'Out',
  });

  // Bring in next batter on wicket (if wickets < 10)
  if (isWicket && active.wickets < 10 && active.nextBatterIndex < battingTeamObj.players.length) {
    active.striker = battingTeamObj.players[active.nextBatterIndex];
    active.nextBatterIndex += 1;
  }

  // Rotate strike on odd batter runs (1 or 3)
  if (runsBatter % 2 === 1) {
    const tmp = active.striker;
    active.striker = active.nonStriker;
    active.nonStriker = tmp;
  }

  // Handle end-of-over strike swap & bowler change on 6th legal delivery
  const overCompleted = isLegal && active.legalBalls > 0 && active.legalBalls % 6 === 0;
  if (overCompleted && active.legalBalls < maxLegalBalls && active.wickets < 10) {
    const tmp = active.striker;
    active.striker = active.nonStriker;
    active.nonStriker = tmp;

    active.currentBowlerIndex = (active.currentBowlerIndex + 1) % bowlingTeamObj.bowlers.length;
    active.currentBowler = bowlingTeamObj.bowlers[active.currentBowlerIndex];
    commentary += ` End of over ${active.legalBalls / 6}: ${active.battingTeam} ${active.runs}/${active.wickets}.`;
  }

  // Determine innings/match completion
  const targetChased =
    state.currentInnings === 2 && active.target !== null && active.runs >= active.target;
  const allOut = active.wickets >= 10;
  const oversDone = active.legalBalls >= maxLegalBalls;

  let startedInnings2 = null;
  let completedCycleRecord = null;
  let nextCycleInningsSeed = null;

  // Snapshot the innings state AFTER this delivery before any rollover resets it
  const inningsAfter = {
    battingTeam: active.battingTeam,
    bowlingTeam: active.bowlingTeam,
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    extras: active.extras,
    wides: active.wides,
    noBalls: active.noBalls,
    target: active.target,
    isCompleted: false,
  };

  let ballCycle = state.cycle;
  let ballInningsNumber = state.currentInnings;
  let scoreboardSnapshot;

  if (state.currentInnings === 1 && (allOut || oversDone)) {
    active.isCompleted = true;
    inningsAfter.isCompleted = true;
    const target = active.runs + 1;
    commentary += ` INNINGS BREAK! ${active.battingTeamName} posted ${active.runs}/${active.wickets}. Target for ${bowlingTeamObj.name}: ${target}.`;

    state.currentInnings = 2;
    state.innings2 = createInningsState(bowlingTeamObj, battingTeamObj, target);
    startedInnings2 = {
      battingTeam: bowlingTeamObj.short,
      bowlingTeam: battingTeamObj.short,
      target,
    };
    scoreboardSnapshot = buildScoreboardSnapshot(state);
  } else if (state.currentInnings === 2 && (targetChased || allOut || oversDone)) {
    active.isCompleted = true;
    inningsAfter.isCompleted = true;

    const inn1 = state.innings1;
    const inn2 = state.innings2;
    let winner = 'TIE';
    let resultText = `Match tied! Both teams finished on ${inn1.runs} runs.`;

    if (inn2.runs > inn1.runs) {
      winner = inn2.battingTeam;
      const wktsLeft = 10 - inn2.wickets;
      resultText = `${inn2.battingTeamName} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}!`;
    } else if (inn1.runs > inn2.runs) {
      winner = inn1.battingTeam;
      const margin = inn1.runs - inn2.runs;
      resultText = `${inn1.battingTeamName} won by ${margin} run${margin === 1 ? '' : 's'}!`;
    }

    const totalRuns = inn1.runs + inn2.runs;
    const teamAInn = inn1.battingTeam === TEAM_A.short ? inn1 : inn2;
    const teamBInn = inn1.battingTeam === TEAM_B.short ? inn1 : inn2;

    completedCycleRecord = {
      cycle: state.cycle,
      winner,
      resultText,
      teamAScore: formatTeamScore(teamAInn),
      teamBScore: formatTeamScore(teamBInn),
      totalRuns,
      totalBand: classifyTotalBand(totalRuns),
      completedAt: nowIso,
    };

    commentary += ` MATCH OVER (Cycle #${state.cycle})! ${resultText} Starting Cycle #${state.cycle + 1} next ball!`;

    // Roll cleanly into the next demo match cycle while preserving monotonic lastSeq
    const nextState = createInitialMatchState({
      matchId: state.matchId,
      oversPerInnings: state.oversPerInnings,
      cycle: state.cycle + 1,
      lastSeq: state.lastSeq,
      lastResult: completedCycleRecord,
    });

    nextCycleInningsSeed = {
      cycle: nextState.cycle,
      battingTeam: nextState.innings1.battingTeam,
      bowlingTeam: nextState.innings1.bowlingTeam,
    };

    scoreboardSnapshot = buildScoreboardSnapshot(nextState);
    return {
      ball: {
        matchId: state.matchId,
        seq,
        cycle: ballCycle,
        inningsNumber: ballInningsNumber,
        overNum,
        ballInOver,
        displayOver,
        batterName,
        bowlerName,
        runsBatter,
        runsExtras,
        runsTotal,
        extraType: outcome.extraType || null,
        isLegal,
        isWicket,
        wicketType: outcome.wicketType || null,
        dismissedBatter,
        commentary,
        inningsAfter,
        startedInnings2: null,
      },
      nextState,
      scoreboardSnapshot,
      completedCycleRecord,
      nextCycleInningsSeed,
    };
  } else {
    scoreboardSnapshot = buildScoreboardSnapshot(state);
  }

  return {
    ball: {
      matchId: state.matchId,
      seq,
      cycle: ballCycle,
      inningsNumber: ballInningsNumber,
      overNum,
      ballInOver,
      displayOver,
      batterName,
      bowlerName,
      runsBatter,
      runsExtras,
      runsTotal,
      extraType: outcome.extraType || null,
      isLegal,
      isWicket,
      wicketType: outcome.wicketType || null,
      dismissedBatter,
      commentary,
      inningsAfter,
      startedInnings2,
    },
    nextState: state,
    scoreboardSnapshot,
    completedCycleRecord,
    nextCycleInningsSeed,
  };
}
