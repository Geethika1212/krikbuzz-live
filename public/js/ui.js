import { el, clearEl, chipClassForBall, labelForBall, formatTime } from './api.js';

/**
 * Pure DOM rendering helpers for Scoreboard, Ball Feed, Predictions, Leaderboard, Chat, AI, and Profile.
 */

export function renderScoreboard(sb) {
  if (!sb) return;

  document.getElementById('header-match-id').textContent = sb.matchId || 'demo';
  document.getElementById('header-seq').textContent = String(sb.lastSeq || 0);
  document.getElementById('sb-match-id').textContent = sb.matchId || 'demo';
  document.getElementById('sb-title').textContent = sb.title || 'Krikbuzz Live Demo Match';
  document.getElementById('sb-format').textContent = sb.format || 'T5 Showcase';
  document.getElementById('sb-cycle').textContent = String(sb.cycle || 1);
  document.getElementById('sb-innings-num').textContent = String(sb.currentInnings || 1);

  const inn = sb.inningsSummary || {};
  document.getElementById('sb-crr').textContent = Number(inn.runRate || 0).toFixed(2);
  document.getElementById('sb-extras').textContent = String(inn.extras || 0);
  document.getElementById('sb-wides').textContent = String(inn.wides || 0);
  document.getElementById('sb-noballs').textContent = String(inn.noBalls || 0);

  const rrrBox = document.getElementById('sb-rrr-box');
  const chaseBar = document.getElementById('sb-chase-bar');
  if (inn.target !== null && inn.target !== undefined) {
    rrrBox.classList.remove('hidden');
    document.getElementById('sb-rrr').textContent =
      inn.requiredRunRate !== null ? Number(inn.requiredRunRate).toFixed(2) : '0.00';
    chaseBar.classList.remove('hidden');
    const runsNeeded = Math.max(0, Number(inn.runsNeeded ?? 0));
    const remBalls = Math.max(0, Number(inn.remainingBalls ?? 0));
    chaseBar.textContent = `Target ${inn.target} · ${inn.battingTeamName} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} from ${remBalls} ball${remBalls === 1 ? '' : 's'}`;
  } else {
    rrrBox.classList.add('hidden');
    chaseBar.classList.add('hidden');
  }

  // Team rows
  const tA = sb.teams?.teamA;
  const tB = sb.teams?.teamB;
  const rowA = document.getElementById('team-a-row');
  const rowB = document.getElementById('team-b-row');
  if (tA) {
    document.getElementById('team-a-name').textContent = tA.name;
    document.getElementById('team-a-runs').textContent = tA.hasBatted ? `${tA.runs}/${tA.wickets}` : '—';
    document.getElementById('team-a-overs').textContent = tA.hasBatted ? `(${tA.overs})` : '';
    document.getElementById('team-a-status').textContent = tA.isBattingNow
      ? 'Batting now'
      : tA.hasBatted
      ? 'Innings completed'
      : 'Yet to bat';
    rowA.classList.toggle('batting', Boolean(tA.isBattingNow));
  }
  if (tB) {
    document.getElementById('team-b-name').textContent = tB.name;
    document.getElementById('team-b-runs').textContent = tB.hasBatted ? `${tB.runs}/${tB.wickets}` : '—';
    document.getElementById('team-b-overs').textContent = tB.hasBatted ? `(${tB.overs})` : '';
    document.getElementById('team-b-status').textContent = tB.isBattingNow
      ? 'Batting now'
      : tB.hasBatted
      ? 'Innings completed'
      : 'Yet to bat';
    rowB.classList.toggle('batting', Boolean(tB.isBattingNow));
  }

  // Previous cycle result banner
  const lastResultBanner = document.getElementById('last-result-banner');
  if (sb.lastResult?.resultText) {
    lastResultBanner.classList.remove('hidden');
    document.getElementById('last-result-text').textContent =
      `Cycle #${sb.lastResult.cycle}: ${sb.lastResult.resultText} (SLR ${sb.lastResult.teamAScore} vs MTK ${sb.lastResult.teamBScore})`;
  } else {
    lastResultBanner.classList.add('hidden');
  }

  // Recent deliveries strip
  const chipsContainer = document.getElementById('recent-chips');
  clearEl(chipsContainer);
  const recent = sb.recentDeliveries || [];
  if (recent.length === 0) {
    chipsContainer.appendChild(el('span', 'muted small', 'Waiting for first ball…'));
  } else {
    for (const ball of recent) {
      const chip = el('span', `ball-chip ${chipClassForBall(ball)}`, ball.label);
      chip.title = `Over ${ball.displayOver} (Seq #${ball.seq})`;
      chipsContainer.appendChild(chip);
    }
  }

  // Batters on crease
  const battersBody = document.getElementById('batters-tbody');
  clearEl(battersBody);
  const batters = sb.batters || [];
  if (batters.length === 0) {
    const tr = el('tr');
    const td = el('td', 'empty-cell', 'No batters active yet.');
    td.colSpan = 6;
    tr.appendChild(td);
    battersBody.appendChild(tr);
  } else {
    for (const b of batters) {
      const tr = el('tr');
      const nameTd = el('td');
      nameTd.textContent = b.name;
      if (b.onStrike) {
        nameTd.appendChild(el('span', 'strike-star', '*'));
      }
      tr.appendChild(nameTd);
      tr.appendChild(el('td', 'num', b.runs));
      tr.appendChild(el('td', 'num', b.balls));
      tr.appendChild(el('td', 'num', b.fours));
      tr.appendChild(el('td', 'num', b.sixes));
      tr.appendChild(el('td', 'num', Number(b.strikeRate || 0).toFixed(1)));
      battersBody.appendChild(tr);
    }
  }

  // Current bowler
  const bowlerBody = document.getElementById('bowler-tbody');
  clearEl(bowlerBody);
  if (!sb.bowler) {
    const tr = el('tr');
    const td = el('td', 'empty-cell', 'No bowler active yet.');
    td.colSpan = 5;
    tr.appendChild(td);
    bowlerBody.appendChild(tr);
  } else {
    const bw = sb.bowler;
    const tr = el('tr');
    tr.appendChild(el('td', '', bw.name));
    tr.appendChild(el('td', 'num', bw.overs));
    tr.appendChild(el('td', 'num', bw.runs));
    tr.appendChild(el('td', 'num', bw.wickets));
    tr.appendChild(el('td', 'num', Number(bw.economy || 0).toFixed(2)));
    bowlerBody.appendChild(tr);
  }

  // Batting scorecard
  const batCard = document.getElementById('batting-card-tbody');
  clearEl(batCard);
  for (const b of sb.battingCard || []) {
    const tr = el('tr');
    const tdName = el('td');
    tdName.appendChild(el('div', '', b.name + (b.onCrease ? ' *' : '')));
    if (b.isOut && b.dismissal) {
      tdName.appendChild(el('div', 'small muted', b.dismissal));
    }
    tr.appendChild(tdName);
    tr.appendChild(el('td', 'num', b.runs));
    tr.appendChild(el('td', 'num', b.balls));
    tr.appendChild(el('td', 'num', Number(b.strikeRate || 0).toFixed(1)));
    batCard.appendChild(tr);
  }

  // Bowling scorecard
  const bowlCard = document.getElementById('bowling-card-tbody');
  clearEl(bowlCard);
  for (const bw of sb.bowlingCard || []) {
    const tr = el('tr');
    tr.appendChild(el('td', '', bw.name));
    tr.appendChild(el('td', 'num', bw.overs));
    tr.appendChild(el('td', 'num', bw.runs));
    tr.appendChild(el('td', 'num', bw.wickets));
    bowlCard.appendChild(tr);
  }
}

function buildBallItem(ball) {
  const item = el('div', 'ball-item');
  item.dataset.seq = String(ball.seq);

  const left = el('div', 'ball-item-left');
  left.appendChild(el('span', 'ball-over', ball.displayOver));
  left.appendChild(el('span', `ball-chip ${chipClassForBall(ball)}`, labelForBall(ball)));
  item.appendChild(left);

  const body = el('div', 'ball-item-body');
  const meta = el('div', 'ball-meta');
  meta.appendChild(el('span', '', `Cycle #${ball.cycle} · Inn ${ball.inningsNumber}`));
  meta.appendChild(el('span', '', `• ${ball.bowlerName} to ${ball.batterName}`));
  meta.appendChild(el('span', '', `• Seq #${ball.seq}`));
  if (ball.createdAt) {
    meta.appendChild(el('span', '', `• ${formatTime(ball.createdAt)}`));
  }
  body.appendChild(meta);

  body.appendChild(el('div', 'ball-commentary', ball.commentary));

  if (ball.aiCommentary) {
    const aiBox = el('div', 'ball-ai-box');
    const tag = el('span', 'badge-ai', 'GEMINI AI');
    aiBox.appendChild(tag);
    aiBox.appendChild(document.createTextNode(` ${ball.aiCommentary}`));
    body.appendChild(aiBox);
  }

  item.appendChild(body);
  return item;
}

export function renderBallFeeds(balls, activeFilter = 'all') {
  document.getElementById('ball-count-label').textContent = String(balls.length);

  // Preview on Live tab (latest 6 newest first)
  const preview = document.getElementById('live-ball-preview');
  clearEl(preview);
  const newestFirst = [...balls].reverse();
  if (newestFirst.length === 0) {
    preview.appendChild(el('div', 'empty-state', 'Waiting for live deliveries from simulator…'));
  } else {
    for (const ball of newestFirst.slice(0, 6)) {
      preview.appendChild(buildBallItem(ball));
    }
  }

  // Full feed with filter
  const filtered = newestFirst.filter((b) => {
    if (activeFilter === 'wickets') return b.isWicket;
    if (activeFilter === 'boundaries') return b.runsBatter >= 4;
    if (activeFilter === 'extras') return Boolean(b.extraType);
    if (activeFilter === 'ai') return Boolean(b.aiCommentary);
    return true;
  });

  const fullFeed = document.getElementById('full-ball-feed');
  clearEl(fullFeed);
  if (filtered.length === 0) {
    fullFeed.appendChild(
      el('div', 'empty-state', balls.length === 0 ? 'No balls recorded yet.' : 'No deliveries match this filter yet.')
    );
  } else {
    for (const ball of filtered.slice(0, 100)) {
      fullFeed.appendChild(buildBallItem(ball));
    }
  }
}

export function renderPredictionStats(data, isAuthenticated) {
  if (!data) return;
  document.getElementById('pred-cycle').textContent = String(data.cycle);
  document.getElementById('pred-form-cycle').textContent = String(data.cycle);
  document.getElementById('pred-stats-cycle').textContent = String(data.cycle);
  document.getElementById('pred-total-count').textContent = String(data.stats?.total || 0);

  const authNotice = document.getElementById('pred-auth-notice');
  const existingBox = document.getElementById('pred-existing-box');
  const submitBtn = document.getElementById('pred-submit-btn');

  authNotice.classList.toggle('hidden', isAuthenticated);

  if (data.myPrediction) {
    existingBox.classList.remove('hidden');
    const bandText = data.myPrediction.predictedTotalBand
      ? ` · Bonus band: ${data.myPrediction.predictedTotalBand.replaceAll('_', ' ')}`
      : '';
    existingBox.textContent = `Locked in for Cycle #${data.cycle}: Winner ${data.myPrediction.predictedWinner}${bandText} (${data.myPrediction.status})`;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Prediction Locked for This Cycle';
  } else {
    existingBox.classList.add('hidden');
    submitBtn.disabled = !isAuthenticated;
    submitBtn.textContent = isAuthenticated ? 'Lock In Prediction' : 'Sign In to Predict';
  }

  const bars = document.getElementById('pred-stats-bars');
  clearEl(bars);
  const total = data.stats?.total || 0;
  if (total === 0) {
    bars.appendChild(el('div', 'empty-state small', 'No votes yet for this cycle. Be the first!'));
    return;
  }

  const labels = [
    { key: 'SLR', label: 'Solar Strikers (SLR)' },
    { key: 'MTK', label: 'Metro Knights (MTK)' },
    { key: 'TIE', label: 'Match Tie (TIE)' },
  ];

  for (const item of labels) {
    const count = data.stats?.byWinner?.[item.key] || 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    const row = el('div', 'bar-row');
    const top = el('div', 'bar-label-row');
    top.appendChild(el('span', '', item.label));
    top.appendChild(el('span', 'muted', `${count} (${pct}%)`));
    const track = el('div', 'bar-track');
    const fill = el('div', 'bar-fill');
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    row.appendChild(top);
    row.appendChild(track);
    bars.appendChild(row);
  }
}

export function renderRecentCycles(cycles) {
  const container = document.getElementById('recent-cycles-list');
  clearEl(container);
  if (!cycles || cycles.length === 0) {
    container.appendChild(el('div', 'empty-state small', 'Completed demo match cycles will appear here automatically.'));
    return;
  }
  for (const c of cycles) {
    const item = el('div', 'cycle-item');
    const top = el('div', 'cycle-item-top');
    top.appendChild(el('span', '', `Cycle #${c.cycle} — Winner: ${c.winner}`));
    top.appendChild(el('span', 'small muted', `${c.totalRuns} runs`));
    item.appendChild(top);
    item.appendChild(el('div', 'small muted', `${c.resultText} (SLR ${c.teamAScore} | MTK ${c.teamBScore})`));
    container.appendChild(item);
  }
}

export function renderLeaderboard(entries) {
  const tbody = document.getElementById('leaderboard-tbody');
  clearEl(tbody);
  if (!entries || entries.length === 0) {
    const tr = el('tr');
    const td = el('td', 'empty-cell', 'No players on the leaderboard yet. Register and make a prediction!');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  for (const row of entries) {
    const tr = el('tr');
    tr.appendChild(el('td', 'num', row.rank));
    const userTd = el('td');
    userTd.appendChild(el('div', '', row.displayName));
    userTd.appendChild(el('div', 'small muted', `@${row.username}`));
    tr.appendChild(userTd);
    tr.appendChild(el('td', 'num', row.points));
    tr.appendChild(el('td', 'num', row.predictionsWon));
    tr.appendChild(el('td', 'num', row.predictionsMade));
    tr.appendChild(el('td', 'num', `${row.accuracyPct}%`));
    tbody.appendChild(tr);
  }
}

export function renderChatMessages(messages) {
  const box = document.getElementById('chat-messages');
  clearEl(box);
  document.getElementById('chat-count-chip').textContent = `${messages.length} messages`;
  if (!messages || messages.length === 0) {
    box.appendChild(el('div', 'empty-state', 'No chat messages yet. Say hello to fellow cricket fans!'));
    return;
  }
  for (const msg of messages) {
    const item = el('div', 'chat-msg');
    const head = el('div', 'chat-msg-head');
    head.appendChild(el('span', 'chat-author', `${msg.displayName} (@${msg.username})`));
    head.appendChild(el('span', 'chat-time', formatTime(msg.createdAt)));
    item.appendChild(head);
    item.appendChild(el('div', 'chat-text', msg.message));
    box.appendChild(item);
  }
  box.scrollTop = box.scrollHeight;
}

export function renderProfile(user, predictions) {
  const guestPanel = document.getElementById('auth-guest-panel');
  const profilePanel = document.getElementById('auth-profile-panel');
  const headerBtn = document.getElementById('header-auth-btn');

  if (!user) {
    guestPanel.classList.remove('hidden');
    profilePanel.classList.add('hidden');
    headerBtn.textContent = 'Sign In';
    return;
  }

  guestPanel.classList.add('hidden');
  profilePanel.classList.remove('hidden');
  headerBtn.textContent = user.displayName.split(' ')[0] || user.username;

  document.getElementById('profile-display-name').textContent = user.displayName;
  document.getElementById('profile-username').textContent = user.username;
  document.getElementById('profile-email').textContent = user.email;
  document.getElementById('profile-points').textContent = String(user.points || 0);
  document.getElementById('profile-won').textContent = String(user.predictionsWon || 0);
  document.getElementById('profile-made').textContent = String(user.predictionsMade || 0);
  document.getElementById('profile-name-input').value = user.displayName;

  const list = document.getElementById('profile-predictions-list');
  clearEl(list);
  if (!predictions || predictions.length === 0) {
    list.appendChild(el('div', 'empty-state small', "You haven't made any predictions yet."));
    return;
  }
  for (const p of predictions) {
    const item = el('div', 'cycle-item');
    const top = el('div', 'cycle-item-top');
    top.appendChild(el('span', '', `Cycle #${p.cycle} · Pick: ${p.predictedWinner}`));
    const outcomeText =
      p.status === 'EVALUATED' ? `${p.pointsAwarded > 0 ? '+' : ''}${p.pointsAwarded} pts` : 'PENDING';
    top.appendChild(el('span', 'small muted', outcomeText));
    item.appendChild(top);
    const details = p.predictedTotalBand
      ? `Bonus band: ${p.predictedTotalBand.replaceAll('_', ' ')} · ${p.status}`
      : p.status;
    item.appendChild(el('div', 'small muted', details));
    list.appendChild(item);
  }
}

export function renderAiStatus(aiStatus) {
  const mini = document.getElementById('ai-mini-status');
  const badge = document.getElementById('ai-config-badge');
  const alertBox = document.getElementById('ai-config-alert');
  const sendBtn = document.getElementById('ai-send-btn');

  if (!aiStatus) return;

  if (aiStatus.configured) {
    mini.textContent = `Gemini AI ready (${aiStatus.model})`;
    badge.className = 'status-pill status-connected';
    badge.textContent = `Active · ${aiStatus.model}`;
    alertBox.classList.add('hidden');
    sendBtn.disabled = false;
  } else {
    mini.textContent = 'Gemini AI not configured (set GEMINI_API_KEY on server)';
    badge.className = 'status-pill status-disconnected';
    badge.textContent = 'API Key Missing';
    alertBox.classList.remove('hidden');
    alertBox.textContent = aiStatus.message;
    sendBtn.disabled = false; // Allow click so user sees explicit server error message cleanly
  }
}

export function appendAiBubble({ role, text, meta = '' }) {
  const transcript = document.getElementById('ai-transcript');
  const empty = transcript.querySelector('.empty-state');
  if (empty) empty.remove();

  const bubble = el('div', `ai-bubble ${role === 'user' ? 'ai-bubble-user' : 'ai-bubble-bot'}`);
  if (meta) {
    bubble.appendChild(el('div', 'ai-bubble-meta', meta));
  }
  bubble.appendChild(el('div', '', text));
  transcript.appendChild(bubble);
  transcript.scrollTop = transcript.scrollHeight;
}
