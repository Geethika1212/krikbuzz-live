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
Edit `.env` and fill in:
- `DATABASE_URL` — e.g. `postgres://postgres:YOUR_PASSWORD@localhost:5432/krikbuzz_live`
- `JWT_SECRET` — any strong random string (32+ chars)
- `GEMINI_API_KEY` — optional for local testing, required for live AI commentary / Ask the Match / AI moderation

#### How to get a Gemini API Key
1. Visit Google AI Studio: https://aistudio.google.com/apikey
2. Sign in with your Google account and click **Create API key**.
3. Paste the key into `.env` as `GEMINI_API_KEY=your_key_here` (never commit `.env` to Git!).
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

## Optional Test Login Configuration

No passwords are hardcoded or committed in source code. To enable a pre-seeded demo account for judges, set these environment variables on your server:
```env
SEED_DEMO_USER=true
DEMO_USER_EMAIL=fan@example.com
DEMO_USER_USERNAME=demo_fan
DEMO_USER_PASSWORD=your-chosen-strong-password
```
Or simply register a fresh account in 10 seconds directly inside the **Account → Register** tab!

---

## REST API Reference

> **Competition Compliance Note:** No external competition specification file was present in the workspace. All endpoint names, schemas, and Socket.IO event names below are cleanly structured REST/WebSocket conventions. If your full competition brief mandates specific path or tool names, update the route/event mappings in `src/routes/` and `src/sockets/socketHandler.js` to match exactly.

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

See the actual test execution log recorded after running tests in the final walkthrough summary.

---

## Deploying to Render

1. Push this folder to a **GitHub** repository (make sure `.env` is NOT committed — `.gitignore` blocks it).
2. Log in to **Render** (https://render.com) → **New +** → **Blueprint** and connect your GitHub repository.
   - `render.yaml` automatically creates:
     - **Web Service:** `krikbuzz-live` (runs `npm install` and `npm start`, health check `/api/health`)
     - **PostgreSQL Database:** `krikbuzz-db` (automatically linked to `DATABASE_URL`)
3. In the Render dashboard for `krikbuzz-live` → **Environment**, add your secret:
   - `GEMINI_API_KEY` = your key from Google AI Studio
   - (Optional) `GEMINI_MODEL` = `gemini-4-hydrogen` (already defaulted)
4. Click **Apply** / **Deploy**. Once live, open the public Render URL — the database initializes itself and the `demo` simulator starts automatically with no manual intervention or laptop needed!

> **Note on Render Free Tier:** Free web services spin down after inactivity. If the competition requires zero cold-start sleep during judging, upgrade the web service to a paid always-on instance or ping `/api/health` on an external uptime monitor.

---

## Feature Implementation Status

### Fully Implemented
- Modular Node.js + Express + Socket.IO backend serving static frontend
- Pure cricket simulation engine (dots, 1/2/3/4/6, WD, NB, wickets, overs, strike rotation, innings transitions, continuous looping)
- Singleton auto-starting simulator (2s interval, persist-before-broadcast, restart resumption)
- PostgreSQL schema, indexes, foreign keys, unique constraints, idempotent init & demo seed
- Socket.IO real-time broadcasting, multi-client support, reconnect & missed-ball recovery via `lastSeq`
- Auth (register, login, bcrypt, JWT, protected routes, profile updates, guest viewing mode)
- Predictions (unique per cycle, stats breakdown, automatic scoring on match completion, leaderboard)
- Fan chat (persisted, broadcasted, length-limited, anti-spam cooldown, local + AI moderation)
- Gemini AI integration via official `@google/genai` SDK (ball commentary, Ask the Match, moderation, caching, timeouts, explicit missing-key handling)
- Mobile-first responsive dark UI (all 9 required sections/pages)
- Render deployment config (`render.yaml`, `/api/health`, graceful `SIGTERM` shutdown)
- Automated unit & integration test suites

### Requires External Credentials / Environment to Exercise Live
- **Live PostgreSQL Server:** Local PostgreSQL 17 service was not responding on `localhost:5432` during initial sandbox setup; supply a running PostgreSQL URL (`DATABASE_URL`) to run integration tests and launch the live database-backed server.
- **Live Gemini API Responses:** Require a valid `GEMINI_API_KEY` set in `.env` (local) or Render Environment Variables (production).
- **Render Public Deployment:** Requires pushing to GitHub and deploying through your Render account.
- **Competition Brief Exact Naming Check:** No competition specification document was inside the workspace folder, so confirm endpoint/tool names against your official competition prompt if any exact names were specified.
