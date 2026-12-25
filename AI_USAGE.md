# AI Usage Log — Krikbuzz Live

## 1. Runtime AI Integration (Google Gemini API)

Krikbuzz Live uses the official **Google Gen AI JavaScript SDK (`@google/genai`)** strictly on the server side (`src/services/aiService.js`). API keys are never sent to the browser.

- **Environment Variable:** `GEMINI_API_KEY`
- **Configurable Model:** `GEMINI_MODEL` (defaults to `gemini-4-hydrogen`)
- **API Surface:** `client.interactions.create({ model, store: false, system_instruction, input, generation_config })`

### Where Gemini is Called
1. **Live AI Ball Commentary (`generateBallCommentary`):**
   - Triggered asynchronously after a ball is persisted to PostgreSQL (only on wickets, boundaries, or every `AI_COMMENTARY_EVERY_N_BALLS` deliveries to protect quota).
   - Grounded strictly in a JSON snapshot of the ball and current scoreboard.
   - Displayed with a distinct **`GEMINI AI`** badge separate from the simulator's base event description.
2. **Ask the Match Assistant (`askTheMatch`):**
   - Triggered by `POST /api/matches/:matchId/ask` (or `/api/ai/ask`).
   - Sends the live scoreboard snapshot plus the last 18 persisted deliveries and the fan's redacted question.
   - Instructs Gemini to answer concisely using *only* the supplied JSON facts and never invent events.
   - Cached briefly per `(matchId, lastSeq, normalizedQuestion)` to save API quota.
3. **Fan Chat Moderation (`moderateChatMessage`):**
   - Runs fast local rule-based guardrails first (profanity, threats, spam links, repeated characters).
   - When `GEMINI_API_KEY` is configured, sends the sanitized message to Gemini to detect subtle abuse/harassment before storing and broadcasting it.

### Safety, Privacy & Cost Controls
- `store: false` on every Gemini call.
- No passwords, emails, JWTs, or user database IDs are ever sent to Gemini.
- `stripSensitiveData()` redacts accidental email addresses, API keys, or Bearer tokens from user text before calling Gemini.
- Hard request timeouts (`AI_REQUEST_TIMEOUT_MS`, default 12s; moderation capped at 6s).
- Rate limiting on `/api/matches/:matchId/ask` and `/api/ai/ask` (`10 req/min/IP`).
- Output sanitization (`sanitizeAiText`) strips HTML/script tags, and the frontend renders text safely via `textContent`.
- **Zero Fake AI:** If `GEMINI_API_KEY` is missing, the backend explicitly returns `503 AI_NOT_CONFIGURED` and the UI shows a clear configuration banner.

## 2. AI-Assisted Development Log

This competition project was designed, coded, documented, and tested with AI engineering assistance inside Antigravity. Key engineering steps reviewed and verified:
- Modular Express + Socket.IO + PostgreSQL architecture
- Cricket rule correctness (wide/no-ball legality, strike rotation, over completion, target/RRR, cycle rollover)
- Persist-before-broadcast simulator loop and `lastSeq` missed-ball recovery contract
- Current `@google/genai` SDK verification via Gemini API docs MCP (`interactions.create` + `gemini-4-hydrogen`)
- Automated unit tests and real database/socket integration tests
- Security review (JWT validation, bcrypt hashing, Zod schemas, Helmet CSP, parameterized SQL, no committed secrets)
