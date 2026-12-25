# Krikbuzz Live

A mobile-first, real-time live cricket match centre powered by **Node.js + Express**, **Socket.IO**, **PostgreSQL**, and **Google Gemini AI**.

> **Simulated Demo Notice:** The always-live match (`id = "demo"`) is generated automatically by Krikbuzz Live's built-in cricket simulator every **2 seconds** (meeting the "at least 1 ball every 3 seconds" requirement with a safety margin). It is clearly labeled as simulated demo data — no paid external cricket feed is used.

---

## Features

- **Always-live Demo Match (`demo`)** — Automatically starts on server boot, loops continuously across T5 cycles (`Solar Strikers` vs `Metro Knights`), persists every ball before broadcasting, and resumes smoothly across server restarts.
- **Realistic Cricket Engine** — Handles dots, singles, doubles, triples, boundaries (4s/6s), wides, no-balls (illegal deliveries do NOT increment legal balls/overs), wickets, batter changes, over completion, strike rotation, innings transitions, target & required run rate.
- **Real-Time Socket.IO + Missed-Ball Recovery** — Broadcasts newly persisted balls and scoreboard snapshots to all concurrent clients. Reconnecting clients send their `lastSeq`, and the server retrieves missed balls strictly in order from PostgreSQL.
- **PostgreSQL Persistence** — Idempotent schema (`users`, `matches`, `innings`, `balls`, `match_cycles`, `predictions`, `chat_messages`) with foreign keys, unique constraints, indexes, and parameterized queries.
- **Predictions & Leaderboard** — Authenticated users pick the match winner (`SLR`, `MTK`, or `TIE`) for **+10 points** and an optional total runs band for **+5 bonus points**. Duplicate predictions per cycle are blocked. Predictions evaluate automatically when each cycle finishes.
- **Moderated Fan Chat** — Real-time chat persisted in PostgreSQL with anti-spam cooldowns, local abuse/link guardrails, and optional Gemini AI moderation before publication.
- **Gemini AI Integration (`@google/genai`)** —
  1. **AI Ball Commentary** (clearly badged `GEMINI AI`, separated from simulator events)
  2. **Ask the Match** assistant grounded strictly in live match state and recent balls
  3. **AI Chat Moderation** before publishing fan chat messages
  - If `GEMINI_API_KEY` is missing, the UI shows an explicit configuration message and the rest of the app continues working without fake AI responses.
- **Security** — `bcryptjs` password hashing, JWT authentication, `helmet` CSP headers, CORS control, `zod` input validation, `express-rate-limit` on auth/chat/AI routes, parameterized SQL, no secrets exposed to the frontend.
- **Mobile-first Dark UI** — Vanilla HTML/CSS/JS SPA with Live Centre, Scoreboard, Ball-by-Ball Commentary, Predictions, Leaderboard, Fan Chat, Ask AI, Login/Register, and User Profile.

---

## Project Structure

```text
krikbuzz-live/
├── package.json              # Scripts & dependencies
├── render.yaml               # Render Blueprint (Web Service + PostgreSQL)
├── .env.example              # Placeholder environment variables
├── .gitignore
├── README.md                 # This file
├── ARCHITECTURE.md           # System diagram, DB schema, event flows, trade-offs
├── AI_USAGE.md               # AI coding & Gemini API usage log
├── public/                   # Frontend (served by Express)
│   ├── index.html            # Accessible mobile-first app shell
│   ├── styles.css            # Dark sports theme & responsive layout
│   └── js/
│       ├── api.js            # Safe DOM helpers, JWT storage, fetch client
│       ├── ui.js             # Scoreboard, feed, chat, AI, prediction renderers
│       └── app.js            # State, routing, Socket.IO + missed-ball recovery
├── src/
│   ├── server.js             # Bootstraps DB, HTTP, Socket.IO, simulator, shutdown
│   ├── app.js                # Express app, Helmet, CORS, routes, static files
│   ├── config/env.js         # Validated environment configuration
│   ├── db/
│   │   ├── pool.js           # Shared pg connection pool + transactions
│   │   ├── schema.js         # Idempotent DDL schema + demo match seed
│   │   ├── repositories.js   # Parameterized SQL data access layer
│   │   └── initCli.js        # CLI runner for npm run db:init
│   ├── middleware/
│   │   ├── auth.js           # requireAuth & optionalAuth JWT middleware
│   │   ├── rateLimit.js      # Rate limiters for API, auth, chat, AI
│   │   └── errorHandler.js   # Consistent JSON error responses
│   ├── validation/schemas.js # Zod request validation schemas
│   ├── utils/
│   │   ├── logger.js         # Structured timestamped logger
│   │   └── sanitize.js       # Text sanitization & secret redaction before LLM calls
│   ├── services/
│   │   ├── cricketEngine.js  # Pure cricket rules & simulation math
│   │   ├── simulatorService.js # Singleton auto-starting simulator (persist-first)
│   │   ├── aiService.js      # Gemini @google/genai integration + caching + timeouts
│   │   ├── authService.js    # Register, login, profile updates
│   │   ├── matchService.js   # Matches, scoreboard, balls, cycles
│   │   ├── predictionService.js # Predictions, stats, leaderboard
│   │   └── chatService.js    # Chat persistence, spam check, moderation
│   ├── sockets/
│   │   └── socketHandler.js  # Socket.IO rooms, join, sync, broadcast
│   └── routes/
│       ├── healthRoutes.js
│       ├── authRoutes.js
│       ├── matchRoutes.js
│       ├── predictionRoutes.js
│       ├── chatRoutes.js
│       └── aiRoutes.js
└── tests/
    ├── cricketEngine.test.js # Unit tests for cricket rules & looping
    ├── validation.test.js    # Unit tests for Zod schemas & sanitization
    ├── aiService.test.js     # Unit tests for Gemini missing-key, mock, moderation
    └── integration.test.js   # Full HTTP + Socket.IO + real PostgreSQL test suite
```

---

## Local Setup (Beginner Friendly)

### 1. Prerequisites
- **Node.js 20+** (you have Node v24 installed)
- **PostgreSQL 14+** running locally (or a free cloud PostgreSQL URL from Render/Neon)

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```powershell
Copy-Item .env.example .env
```
All variables documented in [`.env.example`](.env.example):

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string (Neon `postgresql://...?sslmode=require`, local Postgres, or Render DB). |
| `DATABASE_SSL` | Optional | Auto-detect | Leave blank to auto-detect (`true` for `*.neon.tech` and `sslmode=require`, `false` for `localhost`). |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Optional | Auto-detect | Leave blank (verifies TLS certs for Neon); set `false` only for self-signed cloud DB certs. |
| `JWT_SECRET` | **Yes (prod)** | Ephemeral in dev | Strong random secret (32+ chars) for signing JWT tokens. |
| `JWT_EXPIRES_IN` | Optional | `7d` | JWT expiration window. |
| `PORT` | Optional | `3000` | HTTP server port (set automatically by Render). |
| `NODE_ENV` | Optional | `development` | Set to `production` on Render. |
| `CORS_ORIGIN` | Optional | Same-origin | Comma-separated allowed origins. |
| `DEMO_MATCH_ID` | Optional | `demo` | Match ID for the auto-running simulated demo match. |
| `SIMULATOR_ENABLED` | Optional | `true` | Auto-start the ball simulator on boot. |
| `SIMULATOR_INTERVAL_MS` | Optional | `2000` | Milliseconds between simulated deliveries (2000ms safely beats the 3000ms requirement). |
| `DEMO_OVERS_PER_INNINGS` | Optional | `5` | Overs per innings per demo match cycle. |
| `GEMINI_API_KEY` | Optional | Blank | Server-side key for Gemini commentary, Ask the Match, and AI chat moderation. App runs cleanly without it. |
| `GEMINI_MODEL` | Optional | `gemini-4-hydrogen` | Configurable Gemini model ID. |
| `AI_BALL_COMMENTARY_ENABLED` | Optional | `true` | Enables background per-ball AI commentary when `GEMINI_API_KEY` is set. |
| `AI_COMMENTARY_EVERY_N_BALLS` | Optional | `3` | Frequency cap for routine AI ball commentary to save API quota (wickets/boundaries also trigger). |
| `AI_REQUEST_TIMEOUT_MS` | Optional | `12000` | Hard timeout (ms) for Gemini requests. |
| `SEED_DEMO_USER` | Optional | `false` | Set `true` (with the three `DEMO_USER_*` variables below) to pre-seed a demo account on startup. |
| `DEMO_USER_EMAIL` | Optional | `fan@example.com` | Email used only when `SEED_DEMO_USER=true`. |
| `DEMO_USER_USERNAME` | Optional | `demo_fan` | Username used only when `SEED_DEMO_USER=true`. |
| `DEMO_USER_PASSWORD` | Optional | Blank | Password used only when `SEED_DEMO_USER=true`. Never commit real passwords. |

#### How to get a Gemini API Key (Optional)
1. Visit Google AI Studio: https://aistudio.google.com/apikey
2. Sign in with your Google account and click **Create API key**.
3. Paste the key into `.env` (local) or Render → **Environment** as `GEMINI_API_KEY` (never commit `.env` to Git!).
4. Configurable model via `GEMINI_MODEL` (defaults to `gemini-4-hydrogen`).

### 3. Install & Start
```powershell
npm install
npm start
```
The server automatically:
1. Creates/verifies all PostgreSQL tables and indexes.
2. Seeds match `"demo"` if it does not exist.
3. Starts the automatic ball simulator (1 ball every 2 seconds).
4. Serves the web app at **http://localhost:3000**.

---

## Test Login Instructions

**No default demo login credentials are pre-configured or committed in this repository.**

- **Guest Viewing Mode:** Judges can open the live match (`demo`), scoreboard, ball-by-ball commentary, prediction stats, leaderboard, and fan chat history immediately **without logging in**.
- **To Test Authenticated Features (Predictions, Fan Chat Posting, Profile):**
  1. Open the app and click **Sign In** (top right) → **Register** tab.
  2. Enter any username (3–24 letters/numbers/underscores), email, and password (6+ characters).
  3. Click **Create Account** — you are signed in immediately and can submit predictions and post moderated chat messages.
- **Optional Pre-Seeded Judge Account:** If you want a pre-seeded account on a deployed server, set these environment variables in `.env` or Render (never commit real passwords):
  ```env
  SEED_DEMO_USER=true
  DEMO_USER_EMAIL=fan@example.com
  DEMO_USER_USERNAME=demo_fan
  DEMO_USER_PASSWORD=your-chosen-strong-password
  ```

---

## REST API Reference

> **Competition Compliance Note (Needs Verification Against Official Brief):** No official India AI Open Round 2 specification file was present in this workspace. All REST paths, JSON schemas, Socket.IO event names, and internal function names below were designed using clean conventions and **must be verified against the official competition brief** before final submission:
> - **REST paths to verify:** `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/profile`, `/api/matches`, `/api/matches/:matchId`, `/api/matches/:matchId/scoreboard`, `/api/matches/:matchId/balls`, `/api/matches/:matchId/latest`, `/api/matches/:matchId/cycles`, `/api/matches/:matchId/predictions`, `/api/predictions/me`, `/api/leaderboard`, `/api/matches/:matchId/chat`, `/api/ai/status`, `/api/matches/:matchId/ask`, `/api/ai/ask`, `/api/health`.
> - **Socket.IO event names to verify:** `match:join`, `match:sync`, `match:leave`, `match:snapshot`, `ball:new`, `ball:missed`, `ball:ai_commentary`, `match:completed`, `chat:new`, `prediction:updated`, `leaderboard:updated`, `match:error`.
> - **AI tool/function names:** This project uses direct server-side Gemini calls (`generateBallCommentary`, `askTheMatch`, `moderateChatMessage`) rather than registered function-calling tool names. Verify whether the official brief mandates specific tool names.

### Health
- `GET /api/health` (alias: `GET /healthz`) — Checks DB connectivity, simulator status, and AI configuration.

### Authentication & Profile
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register a new account (`username`, `email`, `password`, optional `displayName`). Returns `{ user, token }` (`201`). |
| `POST` | `/api/auth/login` | Public | Login with `identifier` (email or username) and `password`. Returns `{ user, token }` (`200`). |
| `GET` | `/api/auth/me` | Bearer JWT | Returns current authenticated user. |
| `GET` | `/api/profile` | Bearer JWT | Returns user profile and prediction history. |
| `PATCH` | `/api/profile` | Bearer JWT | Updates `displayName`. |

### Matches & Ball History
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/matches` | List all matches (includes `"demo"`). |
| `GET` | `/api/matches/:matchId` | Match metadata, status, and full scoreboard snapshot. |
| `GET` | `/api/matches/:matchId/scoreboard` | Current scoreboard snapshot only. |
| `GET` | `/api/matches/:matchId/balls?limit=50&afterSeq=0&beforeSeq=&cycle=` | Paginated/recoverable ball history ordered by `seq ASC`. |
| `GET` | `/api/matches/:matchId/latest` | Latest ball, cycle, `latestSeq`, and scoreboard. |
| `GET` | `/api/matches/:matchId/cycles?limit=10` | Recent completed cycle results. |

### Predictions & Leaderboard
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/matches/:matchId/predictions` | Optional JWT | Current cycle vote stats, scoring rules, and your own prediction (if signed in). |
| `POST` | `/api/matches/:matchId/predictions` | Bearer JWT | Submit prediction `{ predictedWinner: "SLR"\|"MTK"\|"TIE", predictedTotalBand?: "UNDER_75"\|"75_TO_95"\|"OVER_95" }`. `409` on duplicate for same cycle. |
| `GET` | `/api/predictions/me` | Bearer JWT | Authenticated user's full prediction history. |
| `GET` | `/api/leaderboard?limit=25` | Public | Leaderboard ranked by stored PostgreSQL points & wins. |

### Fan Chat
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/matches/:matchId/chat?limit=50` | Public | Recent approved fan chat messages. |
| `POST` | `/api/matches/:matchId/chat` | Bearer JWT | Posts `{ message }` (1–280 chars). Runs spam check + moderation before publishing. Returns `422` if blocked. |

### Gemini AI
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/ai/status` | Returns `{ configured, model, ballCommentaryEnabled, message }`. |
| `POST` | `/api/matches/:matchId/ask` | Ask the Match `{ question }`. Returns `200` with grounded answer or `503` if `GEMINI_API_KEY` is missing. |
| `POST` | `/api/ai/ask` | Same as above with optional `matchId` (defaults to `demo`). |

### Sample Error Format
Every error uses a consistent JSON structure:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Username must be at least 3 characters."
  }
}
```

---

## Socket.IO Events

**Client → Server:**
- `match:join` `{ matchId: "demo", lastSeq?: number }` — Joins room. Returns `match:snapshot` (fresh client) or `ball:missed` (reconnecting client with `lastSeq`).
- `match:sync` `{ matchId: "demo", lastSeq: number }` — Requests missed balls strictly after `lastSeq` from PostgreSQL.
- `match:leave` `{ matchId: "demo" }` — Leaves room.

**Server → Client:**
- `match:snapshot` `{ matchId, scoreboard, recentBalls, latestSeq }`
- `ball:new` `{ matchId, ball, scoreboard }`
- `ball:missed` `{ matchId, afterSeq, balls, latestSeq, scoreboard }`
- `ball:ai_commentary` `{ matchId, seq, aiCommentary, aiCommentarySource, model }`
- `match:completed` `{ matchId, result, nextCycle, predictionsEvaluated }`
- `chat:new` `{ matchId, message }`
- `prediction:updated` `{ matchId, cycle, stats }`
- `leaderboard:updated` `{ leaderboard }`
- `match:error` `{ code, message }`

---

## Testing

```powershell
# Run fast unit tests (no database required)
npm run test:unit

# Run all tests (integration tests require DATABASE_URL pointing to PostgreSQL)
npm test
```

**Recorded verification results:**
- `npm run test:unit`: **16 passed, 0 failed** (cricket engine rules, Zod validation, sanitization, Gemini missing-key / mock / cache / moderation).
- `npm test` (with real temporary PostgreSQL 17): **20 passed, 0 failed, 0 skipped** (includes DB seeding, `/api/health`, auth, predictions, chat persistence + moderation block, multi-client Socket.IO broadcast, and disconnect missed-ball recovery).
- Startup without `GEMINI_API_KEY`: Verified server starts cleanly with `geminiConfigured: false` and explicit `AI_NOT_CONFIGURED` (`503`) fallback.

---

## Deploying to Render

### Option A — Web Service with Neon PostgreSQL (Recommended if using Neon)
1. Push this repository to GitHub (`.gitignore` excludes `.env`, `.env.*` except `.env.example`, and `node_modules/`).
2. Log in to **Render** (https://render.com) → **New +** → **Web Service** → connect your GitHub repo.
3. Configure:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. In **Environment Variables**, set:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = your Neon PostgreSQL connection string (`postgresql://...?sslmode=require`)
   - `JWT_SECRET` = a strong random string (32+ chars)
   - `GEMINI_API_KEY` = optional (add later anytime to enable Gemini AI features)
5. Click **Create Web Service**. Once live, the schema initializes automatically and match `demo` starts simulating every 2 seconds with no laptop required.

### Option B — Render Blueprint (Creates a Managed Render PostgreSQL DB)
1. In **Render**, choose **New +** → **Blueprint** and connect your GitHub repository.
2. `render.yaml` provisions both `krikbuzz-live` and `krikbuzz-db` (auto-wired to `DATABASE_URL` and auto-generated `JWT_SECRET`).
3. Add `GEMINI_API_KEY` (optional) in the service's **Environment** tab and deploy.

> **Note on Render Free Tier:** Free web services spin down after inactivity. If the competition requires zero cold-start sleep during judging, upgrade the web service to a paid always-on instance or ping `/api/health` on an external uptime monitor.

---

## AI Usage

Krikbuzz Live uses **Google Gemini (`@google/genai`, default model `gemini-4-hydrogen`)** strictly server-side for three features:
1. **Per-ball AI commentary** (badged `GEMINI AI`, separated from simulator events)
2. **Ask the Match** assistant grounded in live scoreboard state and recent persisted deliveries
3. **Fan chat moderation** (layered after fast local profanity/spam/link guardrails)

`GEMINI_API_KEY` is **optional** — if unset, the app explicitly displays an unconfigured status (`503 AI_NOT_CONFIGURED`) and never fakes AI responses, while the simulator and all non-AI features continue running normally. AI coding assistance in Antigravity was also used during development, architecture, testing, and documentation.

For full details on prompts, privacy/redaction, rate limits, timeouts, caching, and the development log, see **[AI_USAGE.md](AI_USAGE.md)**.

---

## Feature Implementation Status

### Fully Implemented & Tested Locally
- Modular Node.js + Express + Socket.IO backend serving static frontend
- Pure cricket simulation engine (dots, 1/2/3/4/6, WD, NB, wickets, overs, strike rotation, innings transitions, continuous looping)
- Singleton auto-starting simulator (2s interval, persist-before-broadcast, restart resumption)
- PostgreSQL schema, indexes, foreign keys, unique constraints, idempotent init & demo seed (Neon SSL auto-detection included)
- Socket.IO real-time broadcasting, multi-client support, reconnect & missed-ball recovery via `lastSeq`
- Auth (register, login, bcrypt, JWT, protected routes, profile updates, guest viewing mode)
- Predictions (unique per cycle, stats breakdown, automatic scoring on match completion, leaderboard)
- Fan chat (persisted, broadcasted, length-limited, anti-spam cooldown, local + optional AI moderation)
- Gemini AI integration via official `@google/genai` SDK (ball commentary, Ask the Match, moderation, caching, timeouts, explicit missing-key fallback)
- Mobile-first responsive dark UI (all 9 required sections/pages)
- Render deployment config (`render.yaml`, `/api/health`, graceful `SIGTERM` shutdown)
- Automated unit (`16/16`) & PostgreSQL/Socket.IO integration (`20/20`) tests
- GitHub repository initialized and pushed (`main`) with `.env` excluded

### Pending External Setup / Final Verification
- **Live Neon Database Connection Test:** Requires placing your real Neon `DATABASE_URL` into local `.env` (and Render Environment Variables).
- **Live Gemini API Verification:** Optional; tested with mocks and missing-key fallback until a real `GEMINI_API_KEY` is set.
- **Render Public Deployment:** Requires creating the Web Service on Render connected to GitHub and confirming the live public URL responds on `/api/health`.
- **Official Round 2 Brief Compliance Check:** Verify exact REST paths, Socket.IO events, and any required AI tool names listed above against the official India AI Open Round 2 brief.
