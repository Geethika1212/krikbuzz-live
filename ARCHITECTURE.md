# Architecture — Krikbuzz Live

## System Overview

```mermaid
flowchart LR
  subgraph Client["Browser Client (Mobile-First SPA)"]
    UI["HTML/CSS/Vanilla JS UI"]
    SIOClient["Socket.IO Client\n(tracks lastSeq)"]
  end

  subgraph Server["Single Node.js Process (Express + Socket.IO)"]
    API["REST API Routes\n(Auth, Matches, Preds, Chat, AI)"]
    MW["Middleware\n(Helmet, CORS, Zod, JWT, RateLimit)"]
    SIO["Socket.IO Server\n(match:join / match:sync)"]
    SIM["Singleton Match Simulator\n(2s interval, auto-start)"]
    ENG["Pure Cricket Engine\n(cricketEngine.js)"]
    REPO["Repository Layer\n(Parameterized SQL)"]
    AI["Gemini AI Service\n(@google/genai + TTL Cache)"]
  end

  PG[("PostgreSQL\nPersistent Storage")]
  GEM["Google Gemini API\n(External LLM)"]

  UI -- "HTTP/JSON" --> MW --> API --> REPO --> PG
  SIOClient <-- "WebSocket" --> SIO --> REPO
  SIM --> ENG
  SIM -- "1. Persist First (TX)" --> REPO
  SIM -- "2. Broadcast ball:new" --> SIO
  SIM -. "3. Optional async" .-> AI
  API --> AI
  AI -. "HTTPS (server-side key)" .-> GEM
```

## Component Responsibilities

| Component | File(s) | Responsibility |
|---|---|---|
| Entry & Lifecycle | `src/server.js` | Initializes DB, binds HTTP + Socket.IO, starts singleton simulator, handles `SIGTERM`/`SIGINT` graceful shutdown. |
| Web App | `src/app.js` | Configures Helmet CSP, CORS, JSON limits, health checks, REST routes, static file serving, and JSON error handler. |
| Config | `src/config/env.js` | Loads `.env`, enforces production `JWT_SECRET`, exposes typed safe defaults without leaking secrets. |
| Database Layer | `src/db/pool.js`, `schema.js`, `repositories.js` | Connection pool with SSL detection, transactions (`withTransaction`), idempotent DDL & demo seed, parameterized queries only. |
| Cricket Engine | `src/services/cricketEngine.js` | Pure rules engine: ball legality, extras (WD/NB), wickets, strike rotation, over completion, innings transition, cycle rollover. |
| Simulator | `src/services/simulatorService.js` | Single instance per process, 2s loop, **persist-before-broadcast**, recovers from DB failure using authoritative DB state, triggers prediction evaluation. |
| Real-Time | `src/sockets/socketHandler.js` | Manages room `match:<id>`, fresh snapshots, `lastSeq` missed-ball recovery from PostgreSQL, and broadcasts. |
| AI Service | `src/services/aiService.js` | Uses official `@google/genai` SDK (`interactions.create`), redacts sensitive data, enforces timeout, caches results, degrades cleanly if key is absent. |
| Security & Validation | `src/middleware/*`, `src/validation/schemas.js` | Zod validation, bcrypt password hashing, JWT auth, rate limits on auth/chat/AI. |
| Frontend | `public/*` | Accessible dark-theme mobile-first SPA. Uses `textContent` (no unsafe `innerHTML`), deduplicates balls by `seq` in a `Map`, stores `lastSeq` in `localStorage`. |

## Database Schema Relationships

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : posts
  matches ||--o{ innings : has
  matches ||--o{ balls : records
  matches ||--o{ match_cycles : archives
  matches ||--o{ predictions : receives
  matches ||--o{ chat_messages : hosts

  users {
    int id PK
    varchar username UK
    varchar email UK
    text password_hash
    int points
    int predictions_made
    int predictions_won
  }
  matches {
    varchar id PK
    varchar status
    int current_cycle
    bigint last_seq
    jsonb state_json
    jsonb last_result
  }
  match_cycles {
    int id PK
    varchar match_id FK
    int cycle
    varchar team_a_score
    varchar team_b_score
    varchar winner
    text result_text
    int total_runs
  }
  innings {
    int id PK
    varchar match_id FK
    int cycle
    int innings_number
    int runs
    int wickets
    int legal_balls
    int extras
    int target
  }
  balls {
    bigint id PK
    varchar match_id FK
    bigint seq
    int cycle
    int innings_number
    varchar display_over
    int runs_total
    varchar extra_type
    boolean is_legal
    boolean is_wicket
    text commentary
    text ai_commentary
  }
  predictions {
    int id PK
    int user_id FK
    varchar match_id FK
    int cycle
    varchar predicted_winner
    varchar predicted_total_band
    varchar status
    int points_awarded
  }
  chat_messages {
    int id PK
    varchar match_id FK
    int user_id FK
    text message
    varchar moderation_status
    varchar moderation_source
  }
```

## Real-Time Delivery & Missed-Ball Recovery Flow

```mermaid
sequenceDiagram
  participant Sim as Match Simulator
  participant DB as PostgreSQL
  participant IO as Socket.IO Server
  participant C as Browser Client

  Sim->>Sim: simulateNextBall(state) -> seq = 42
  Sim->>DB: BEGIN -> INSERT balls(42), UPDATE innings, UPDATE matches -> COMMIT
  DB-->>Sim: Persisted ball #42
  Sim->>IO: emit ball:new (seq=42, scoreboard)
  IO->>C: ball:new (seq=42)
  Note over C: Client disconnects during balls #43, #44, #45
  Sim->>DB: Persist #43, #44, #45
  C->>IO: Reconnect + match:join { matchId: "demo", lastSeq: 42 }
  IO->>DB: SELECT * FROM balls WHERE match_id='demo' AND seq > 42 ORDER BY seq ASC
  DB-->>IO: [#43, #44, #45]
  IO->>C: ball:missed { balls: [#43,#44,#45], scoreboard }
  C->>C: Deduplicate by seq, sort ascending, update UI
```

## Key Design Decisions & Trade-offs

1. **Single-process Node.js server:** Serving Express, Socket.IO, and static frontend from one process makes deployment on Render trivial and beginner-friendly. Trade-off: horizontal multi-instance scaling would require a Redis Socket.IO adapter and a distributed leader lock so only one simulator runs.
2. **Persist-before-broadcast with row locking (`FOR UPDATE`):** Guarantees that clients never see a ball that failed to save to PostgreSQL, and `seq` remains strictly monotonic.
3. **Pure Cricket Engine separation:** Isolating cricket math in `cricketEngine.js` makes every rule (extras, strike rotation, innings transition, rollover) trivially unit-testable without needing a database.
4. **Local + Gemini dual moderation:** Fast regex checks block obvious profanity/links/spam instantly and for free; Gemini handles nuanced harassment/toxicity when `GEMINI_API_KEY` is configured. Fails open to local guardrails if Gemini times out so real fans aren't locked out.
5. **Non-blocking AI ball commentary:** Runs asynchronously *after* `ball:new` is broadcast, and only every `N` balls (plus wickets and boundaries), so Gemini latency or quota limits never delay or crash the simulator.
6. **Vanilla JS + `textContent`:** Zero build step (easy for beginners to inspect/modify) and strong XSS safety since untrusted chat and AI strings are never injected via `innerHTML`.
