/**
 * Safe DOM helper utilities + API client for Krikbuzz Live.
 * Never injects untrusted text via innerHTML (prevents XSS).
 */

const TOKEN_KEY = 'krikbuzz_jwt_token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors (private browsing)
  }
}

export async function apiRequest(path, { method = 'GET', body = null, auth = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getToken();
  if (token && (auth || true)) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error('Network error: unable to reach the Krikbuzz Live server.');
    err.code = 'NETWORK_ERROR';
    err.status = 0;
    throw err;
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  }

  if (!response.ok) {
    const msg = data?.error?.message || `Request failed (${response.status})`;
    const err = new Error(msg);
    err.status = response.status;
    err.code = data?.error?.code || 'API_ERROR';
    err.details = data?.error?.details || null;
    throw err;
  }

  return data;
}

export function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

export function clearEl(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function formatTime(isoString) {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

export function chipClassForBall(ball) {
  if (ball.isWicket || ball.label === 'W') return 'chip-wicket';
  if (ball.extraType === 'WD' || ball.extraType === 'NB') return 'chip-extra';
  const runs = ball.runsTotal ?? Number(ball.label);
  if (runs === 6) return 'chip-six';
  if (runs === 4) return 'chip-four';
  if (runs === 0) return 'chip-dot';
  return '';
}

export function labelForBall(ball) {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'WD') return 'WD';
  if (ball.extraType === 'NB') return ball.runsBatter > 0 ? `NB+${ball.runsBatter}` : 'NB';
  return String(ball.runsTotal ?? 0);
}

export function showToast(message, type = 'info', durationMs = 3800) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = el('div', `toast toast-${type}`, message);
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, durationMs);
}
