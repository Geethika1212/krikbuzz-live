import { apiRequest, getToken, setToken, showToast } from './api.js';
import {
  renderScoreboard,
  renderBallFeeds,
  renderPredictionStats,
  renderRecentCycles,
  renderLeaderboard,
  renderChatMessages,
  renderProfile,
  renderAiStatus,
  appendAiBubble,
} from './ui.js';

const MATCH_ID = 'demo';
const LAST_SEQ_KEY = `krikbuzz_last_seq_${MATCH_ID}`;

const state = {
  user: null,
  scoreboard: null,
  ballsBySeq: new Map(), // guarantees deduplication + strict ordering
  lastSeq: 0,
  activeView: 'live',
  ballFilter: 'all',
  chatMessages: [],
  chatIds: new Set(),
  aiStatus: null,
  socket: null,
  hasConnectedOnce: false,
};

function readStoredLastSeq() {
  try {
    const val = Number.parseInt(localStorage.getItem(LAST_SEQ_KEY), 10);
    return Number.isInteger(val) && val >= 0 ? val : 0;
  } catch {
    return 0;
  }
}

function saveLastSeq(seq) {
  state.lastSeq = Math.max(state.lastSeq, Number(seq) || 0);
  try {
    localStorage.setItem(LAST_SEQ_KEY, String(state.lastSeq));
  } catch {
    // ignore storage errors
  }
}

function sortedBalls() {
  return [...state.ballsBySeq.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * Deduplicates incoming balls by seq number and keeps the last 200 in memory.
 */
function upsertBalls(balls) {
  let addedCount = 0;
  for (const ball of balls || []) {
    if (!ball || typeof ball.seq !== 'number') continue;
    const isNew = !state.ballsBySeq.has(ball.seq);
    state.ballsBySeq.set(ball.seq, ball);
    if (isNew) addedCount += 1;
    if (ball.seq > state.lastSeq) {
      saveLastSeq(ball.seq);
    }
  }

  // Keep memory bounded while maintaining newest deliveries
  if (state.ballsBySeq.size > 200) {
    const all = sortedBalls();
    const trimmed = all.slice(-200);
    state.ballsBySeq = new Map(trimmed.map((b) => [b.seq, b]));
  }
  return addedCount;
}

function setConnectionStatus(mode, text) {
  const pill = document.getElementById('connection-pill');
  const label = document.getElementById('connection-label');
  pill.className = `status-pill status-${mode}`;
  label.textContent = text;
}

function showGlobalError(msg) {
  const box = document.getElementById('global-error');
  if (!msg) {
    box.classList.add('hidden');
    box.textContent = '';
    return;
  }
  box.classList.remove('hidden');
  box.textContent = msg;
}

function showSyncBanner(msg, autoClearMs = 4500) {
  const box = document.getElementById('sync-banner');
  if (!msg) {
    box.classList.add('hidden');
    box.textContent = '';
    return;
  }
  box.classList.remove('hidden');
  box.textContent = msg;
  if (autoClearMs > 0) {
    setTimeout(() => {
      if (box.textContent === msg) box.classList.add('hidden');
    }, autoClearMs);
  }
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-tab, .mob-tab').forEach((btn) => {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle('active', active);
    if (btn.classList.contains('nav-tab')) {
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    }
  });

  if (viewName === 'predictions') {
    void refreshPredictions();
    void refreshCycles();
  } else if (viewName === 'leaderboard') {
    void refreshLeaderboard();
  } else if (viewName === 'chat') {
    updateChatAuthVisibility();
  } else if (viewName === 'account' && state.user) {
    void refreshProfile();
  }
}

function updateChatAuthVisibility() {
  const isAuthed = Boolean(state.user);
  document.getElementById('chat-auth-notice').classList.toggle('hidden', isAuthed);
  document.getElementById('chat-input').disabled = !isAuthed;
  document.getElementById('chat-send-btn').disabled = !isAuthed;
}

async function loadInitialData() {
  try {
    showGlobalError('');
    const [matchRes, ballsRes, chatRes, lbRes, aiRes, cyclesRes] = await Promise.all([
      apiRequest(`/matches/${MATCH_ID}`),
      apiRequest(`/matches/${MATCH_ID}/balls?limit=50`),
      apiRequest(`/matches/${MATCH_ID}/chat?limit=50`),
      apiRequest('/leaderboard?limit=25'),
      apiRequest('/ai/status'),
      apiRequest(`/matches/${MATCH_ID}/cycles?limit=10`),
    ]);

    if (matchRes?.match?.scoreboard) {
      state.scoreboard = matchRes.match.scoreboard;
      renderScoreboard(state.scoreboard);
    }

    if (ballsRes?.balls) {
      upsertBalls(ballsRes.balls);
      renderBallFeeds(sortedBalls(), state.ballFilter);
    }

    if (chatRes?.messages) {
      state.chatMessages = chatRes.messages;
      state.chatIds = new Set(chatRes.messages.map((m) => m.id));
      renderChatMessages(state.chatMessages);
    }

    if (lbRes?.leaderboard) {
      renderLeaderboard(lbRes.leaderboard);
    }

    if (aiRes) {
      state.aiStatus = aiRes;
      renderAiStatus(aiRes);
    }

    if (cyclesRes?.cycles) {
      renderRecentCycles(cyclesRes.cycles);
    }

    await refreshPredictions();
  } catch (err) {
    showGlobalError(err.message || 'Unable to load initial match data.');
  }
}

async function loadCurrentUser() {
  if (!getToken()) {
    state.user = null;
    renderProfile(null, []);
    updateChatAuthVisibility();
    return;
  }
  try {
    const profile = await apiRequest('/profile', { auth: true });
    state.user = profile.user;
    renderProfile(profile.user, profile.predictions);
    updateChatAuthVisibility();
  } catch {
    setToken('');
    state.user = null;
    renderProfile(null, []);
    updateChatAuthVisibility();
  }
}

async function refreshProfile() {
  if (!getToken()) return;
  try {
    const profile = await apiRequest('/profile', { auth: true });
    state.user = profile.user;
    renderProfile(profile.user, profile.predictions);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function refreshPredictions() {
  try {
    const data = await apiRequest(`/matches/${MATCH_ID}/predictions`);
    renderPredictionStats(data, Boolean(state.user));
  } catch (err) {
    console.warn('Prediction fetch failed:', err.message);
  }
}

async function refreshCycles() {
  try {
    const res = await apiRequest(`/matches/${MATCH_ID}/cycles?limit=10`);
    renderRecentCycles(res.cycles || []);
  } catch (err) {
    console.warn('Cycles fetch failed:', err.message);
  }
}

async function refreshLeaderboard() {
  try {
    const res = await apiRequest('/leaderboard?limit=25');
    renderLeaderboard(res.leaderboard || []);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function initSocket() {
  if (typeof window.io !== 'function') {
    setConnectionStatus('disconnected', 'Socket unavailable');
    showGlobalError('Real-time Socket.IO client library failed to load.');
    return;
  }

  const stored = readStoredLastSeq();
  if (stored > 0 && state.lastSeq === 0) {
    // Wait until initial fetch finishes; socket will sync any newer balls cleanly
    state.lastSeq = stored;
  }

  const socket = window.io({
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 6000,
    timeout: 15_000,
  });

  state.socket = socket;

  socket.on('connect', () => {
    setConnectionStatus('connected', 'Live');
    const isReconnect = state.hasConnectedOnce;
    state.hasConnectedOnce = true;

    // On reconnection (or returning browser tab with stored seq), send lastSeq to recover missed balls
    const lastSeqToSync = isReconnect ? state.lastSeq : state.lastSeq > 0 ? state.lastSeq : null;

    socket.emit(
      'match:join',
      { matchId: MATCH_ID, lastSeq: lastSeqToSync },
      (ack) => {
        if (ack?.ok && ack.mode === 'sync' && ack.recoveredCount > 0) {
          showSyncBanner(`Reconnected! Recovered ${ack.recoveredCount} missed delivery(s) in order.`);
        }
      }
    );
  });

  socket.on('disconnect', () => {
    setConnectionStatus('disconnected', 'Reconnecting…');
  });

  socket.on('connect_error', () => {
    setConnectionStatus('disconnected', 'Offline · Retrying');
  });

  socket.on('match:snapshot', (payload) => {
    if (payload?.scoreboard) {
      state.scoreboard = payload.scoreboard;
      renderScoreboard(state.scoreboard);
    }
    if (payload?.recentBalls?.length) {
      upsertBalls(payload.recentBalls);
      renderBallFeeds(sortedBalls(), state.ballFilter);
    }
  });

  socket.on('ball:new', (payload) => {
    if (!payload?.ball) return;
    const prevSeq = state.lastSeq;
    const added = upsertBalls([payload.ball]);

    // Detect unexpected gap (e.g., dropped packet) and request missed balls automatically
    if (prevSeq > 0 && payload.ball.seq > prevSeq + 1) {
      socket.emit('match:sync', { matchId: MATCH_ID, lastSeq: prevSeq });
    }

    if (payload.scoreboard) {
      state.scoreboard = payload.scoreboard;
      renderScoreboard(state.scoreboard);
    }
    if (added > 0) {
      renderBallFeeds(sortedBalls(), state.ballFilter);
    }
  });

  socket.on('ball:missed', (payload) => {
    const balls = payload?.balls || [];
    const added = upsertBalls(balls);
    if (payload?.scoreboard) {
      state.scoreboard = payload.scoreboard;
      renderScoreboard(state.scoreboard);
    }
    if (added > 0) {
      renderBallFeeds(sortedBalls(), state.ballFilter);
      showSyncBanner(`Synced ${added} missed delivery(s) from database.`);
    }
  });

  socket.on('ball:ai_commentary', (payload) => {
    if (!payload || !payload.seq) return;
    const existing = state.ballsBySeq.get(payload.seq);
    if (existing) {
      existing.aiCommentary = payload.aiCommentary;
      existing.aiCommentarySource = payload.aiCommentarySource;
      renderBallFeeds(sortedBalls(), state.ballFilter);
    }
  });

  socket.on('match:completed', (payload) => {
    const res = payload?.result;
    if (res?.resultText) {
      showToast(`Cycle #${res.cycle} finished: ${res.resultText}`, 'info', 6000);
    }
    void refreshPredictions();
    void refreshCycles();
    if (state.user) void refreshProfile();
  });

  socket.on('prediction:updated', () => {
    if (state.activeView === 'predictions') {
      void refreshPredictions();
    }
  });

  socket.on('leaderboard:updated', (payload) => {
    if (payload?.leaderboard) {
      renderLeaderboard(payload.leaderboard);
    }
  });

  socket.on('chat:new', (payload) => {
    const msg = payload?.message;
    if (!msg || state.chatIds.has(msg.id)) return;
    state.chatIds.add(msg.id);
    state.chatMessages.push(msg);
    if (state.chatMessages.length > 80) {
      const removed = state.chatMessages.shift();
      if (removed) state.chatIds.delete(removed.id);
    }
    renderChatMessages(state.chatMessages);
  });

  socket.on('match:error', (err) => {
    showToast(err?.message || 'Real-time match error.', 'error');
  });
}

function wireEvents() {
  // Primary nav + mobile nav + quick goto links
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goto));
  });
  document.getElementById('header-auth-btn').addEventListener('click', () => switchView('account'));

  // Batting / Bowling subtabs
  document.querySelectorAll('[data-card-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.cardTab;
      document.querySelectorAll('[data-card-tab]').forEach((t) => {
        const active = t.dataset.cardTab === mode;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.getElementById('card-batting-panel').classList.toggle('hidden', mode !== 'batting');
      document.getElementById('card-bowling-panel').classList.toggle('hidden', mode !== 'bowling');
    });
  });

  // Ball commentary filters
  document.querySelectorAll('[data-ball-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.ballFilter = chip.dataset.ballFilter;
      document.querySelectorAll('[data-ball-filter]').forEach((c) => {
        c.classList.toggle('active', c.dataset.ballFilter === state.ballFilter);
      });
      renderBallFeeds(sortedBalls(), state.ballFilter);
    });
  });

  // Manual sync missed balls button
  document.getElementById('btn-sync-missed').addEventListener('click', () => {
    if (!state.socket?.connected) {
      showToast('Socket is currently reconnecting…', 'info');
      return;
    }
    state.socket.emit('match:sync', { matchId: MATCH_ID, lastSeq: state.lastSeq }, (ack) => {
      if (ack?.ok) {
        showToast(
          ack.recoveredCount > 0
            ? `Recovered ${ack.recoveredCount} missed ball(s).`
            : 'Already up to date with the latest ball!',
          'success'
        );
      }
    });
  });

  // Refresh buttons
  document.getElementById('btn-refresh-cycles').addEventListener('click', () => void refreshCycles());
  document.getElementById('btn-refresh-leaderboard').addEventListener('click', () => void refreshLeaderboard());
  document.getElementById('btn-refresh-profile').addEventListener('click', () => void refreshProfile());

  // Auth tabs
  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.authTab;
      document.querySelectorAll('[data-auth-tab]').forEach((t) => {
        const active = t.dataset.authTab === mode;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.getElementById('login-form').classList.toggle('hidden', mode !== 'login');
      document.getElementById('register-form').classList.toggle('hidden', mode !== 'register');
    });
  });

  // Login form
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('login-error');
    errBox.classList.add('hidden');
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: {
          identifier: document.getElementById('login-identifier').value.trim(),
          password: document.getElementById('login-password').value,
        },
      });
      setToken(res.token);
      state.user = res.user;
      await refreshProfile();
      updateChatAuthVisibility();
      await refreshPredictions();
      e.target.reset();
      showToast(`Welcome back, ${res.user.displayName}!`, 'success');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Register form
  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('register-error');
    errBox.classList.add('hidden');
    try {
      const displayVal = document.getElementById('reg-display').value.trim();
      const body = {
        username: document.getElementById('reg-username').value.trim(),
        email: document.getElementById('reg-email').value.trim(),
        password: document.getElementById('reg-password').value,
      };
      if (displayVal) body.displayName = displayVal;

      const res = await apiRequest('/auth/register', { method: 'POST', body });
      setToken(res.token);
      state.user = res.user;
      await refreshProfile();
      updateChatAuthVisibility();
      await refreshPredictions();
      e.target.reset();
      showToast('Account created! You can now predict & chat.', 'success');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Logout
  document.getElementById('btn-logout').addEventListener('click', () => {
    setToken('');
    state.user = null;
    renderProfile(null, []);
    updateChatAuthVisibility();
    void refreshPredictions();
    showToast('Signed out.', 'info');
  });

  // Update display name
  document.getElementById('profile-update-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('profile-error');
    errBox.classList.add('hidden');
    try {
      const displayName = document.getElementById('profile-name-input').value.trim();
      const res = await apiRequest('/profile', {
        method: 'PATCH',
        auth: true,
        body: { displayName },
      });
      state.user = res.user;
      await refreshProfile();
      showToast('Display name updated!', 'success');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Predictions form
  document.getElementById('prediction-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('pred-form-error');
    errBox.classList.add('hidden');
    if (!state.user) {
      switchView('account');
      return;
    }
    const chosen = e.target.querySelector('input[name="predictedWinner"]:checked');
    if (!chosen) {
      errBox.textContent = 'Please select SLR, MTK, or TIE.';
      errBox.classList.remove('hidden');
      return;
    }
    const band = document.getElementById('pred-total-band').value || null;
    try {
      await apiRequest(`/matches/${MATCH_ID}/predictions`, {
        method: 'POST',
        auth: true,
        body: { predictedWinner: chosen.value, predictedTotalBand: band },
      });
      showToast('Prediction locked in for this cycle!', 'success');
      await refreshPredictions();
      await refreshProfile();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  // Fan chat char counter + submit
  const chatInput = document.getElementById('chat-input');
  chatInput.addEventListener('input', () => {
    document.getElementById('chat-char-count').textContent = String(chatInput.value.length);
  });

  document.getElementById('chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('chat-error');
    errBox.classList.add('hidden');
    if (!state.user) {
      switchView('account');
      return;
    }
    const msg = chatInput.value.trim();
    if (!msg) return;

    const btn = document.getElementById('chat-send-btn');
    btn.disabled = true;
    try {
      const res = await apiRequest(`/matches/${MATCH_ID}/chat`, {
        method: 'POST',
        auth: true,
        body: { message: msg },
      });
      // Immediately add if socket hasn't echoed yet (deduped by message id)
      if (res?.message && !state.chatIds.has(res.message.id)) {
        state.chatIds.add(res.message.id);
        state.chatMessages.push(res.message);
        renderChatMessages(state.chatMessages);
      }
      chatInput.value = '';
      document.getElementById('chat-char-count').textContent = '0';
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = !state.user;
    }
  });

  // Ask the Match AI suggested prompts + submit
  document.querySelectorAll('[data-ask-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('ai-input').value = btn.dataset.askPrompt;
      document.getElementById('ai-input').focus();
    });
  });

  document.getElementById('ai-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('ai-error');
    errBox.classList.add('hidden');
    const input = document.getElementById('ai-input');
    const question = input.value.trim();
    if (!question) return;

    const btn = document.getElementById('ai-send-btn');
    btn.disabled = true;
    btn.textContent = 'Thinking…';
    appendAiBubble({ role: 'user', text: question, meta: 'You' });
    input.value = '';

    try {
      const res = await apiRequest(`/matches/${MATCH_ID}/ask`, {
        method: 'POST',
        body: { question },
      });
      appendAiBubble({
        role: 'bot',
        text: res.answer,
        meta: `Gemini AI (${res.model}) · Grounded as of Seq #${res.asOfSeq}${res.cached ? ' · cached' : ''}`,
      });
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
      appendAiBubble({
        role: 'bot',
        text: err.message,
        meta: err.code === 'AI_NOT_CONFIGURED' ? 'AI Configuration Required' : 'AI Unavailable',
      });
    } finally {
      btn.disabled = false;
      btn.textContent = 'Ask AI';
    }
  });
}

async function bootstrap() {
  wireEvents();
  await loadCurrentUser();
  await loadInitialData();
  initSocket();
}

void bootstrap();
