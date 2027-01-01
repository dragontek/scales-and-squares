# Scales & Squares

**by Dragontek Software**

An open-source, offline-first **Progressive Web App (PWA)** multi-game pub tabletop hub with an Old English tavern & medieval dragon aesthetic — packaged as a **single self-contained Go + PocketBase executable** with the React + Vite frontend embedded right inside.

---

## Games Included

| Game | Offline AI | Pass & Play (2P) | Online PvP & Rooms | Ranked Leaderboards |
| :--- | :---: | :---: | :---: | :---: |
| **Chess** | Stockfish 19 WASM (Beginner → Master) | — | Rooms, QR Share, Spectators, Quick Match | PvP Elo + 5 AI tiers |
| **Reversi (Othello)** | Corner-weighted Alpha-Beta (Easy / Med / Hard) | Yes | Rooms, QR Share, Spectators, Quick Match | PvP Elo + 3 AI tiers |
| **Connect Four** | Center-out Alpha-Beta (Easy / Med / Hard) | Yes | Rooms, QR Share, Spectators, Quick Match | PvP Elo + 3 AI tiers |
| **Checkers (Draughts)** | Mandatory-jump Alpha-Beta (Easy / Med / Hard) | Yes | Rooms, QR Share, Spectators, Quick Match | PvP Elo + 3 AI tiers |

---

## Highlights

- **Single Executable Architecture:** Built on [PocketBase](https://pocketbase.io/) (Go + SQLite WAL + Realtime SSE) with `//go:embed all:web/dist` serving the entire PWA, custom server-validated Go game routes (`/api/ss/*`), Auth, and Realtime from one binary.
- **100% Offline-First PWA:** Installable on iOS, Android, and desktop. Stockfish WASM, all tabletop AIs, sound effects, tutorials, and saved games work completely offline when signed out.
- **Beginner-Friendly AI Coach & UK Voice:**
  - Instant Stockfish-grounded coaching in plain everyday English (no cryptic algebraic notation like `Bxh3`).
  - Optional on-device WebLLM (`@mlc-ai/web-llm`) via WebGPU or optional online LLM proxy.
  - Instant UK English system voice + optional neural **Kokoro-82M** ONNX TTS (`kokoro-js`), plus spoken "How to Play" tutorials for all 4 games.
- **Fair Ranked vs. Practice Modes:**
  - **Signed Out = Offline Practice** (Undo, AI Coach, and voice enabled).
  - **Signed In = Online Mode** with **Ranked** (tracks W/L on leaderboards; Undo, Coach, and mid-game difficulty changes locked) and **Practice** (unranked with Undo & Coach), plus **Online PvP** rooms with QR code sharing, live spectators, and **Challenge the Winner**.
- **Subtle Web Audio Sound Effects:** Zero-asset synthesized wooden taps, captures, disc flips, drops, and check/game-over chimes.

---

## Quick Start (Docker)

Run the prebuilt container image from GitHub Container Registry:

```bash
docker run -d \
  --name scales-and-squares \
  -p 8090:8090 \
  -v pb_data:/pb/pb_data \
  ghcr.io/dragontek/scales-and-squares:latest
```

Or with Docker Compose:

```bash
docker compose up -d
```

Then open:
- **App:** `http://localhost:8090/`
- **PocketBase Admin UI:** `http://localhost:8090/_/` (create your admin account on first boot; all collections and indexes are auto-created automatically).

### Enabling Google & Apple Sign-In
1. Open the PocketBase Admin UI at `/_/`.
2. Go to **Collections → `users` → Edit → Options → OAuth2**.
3. Enable **Google** and/or **Apple** and enter your OAuth client credentials.

### Optional Online AI Coach Proxy
Set these environment variables on the container/binary if you want to offer a server-side OpenAI-compatible coach:
- `COACH_API_URL` (e.g. `https://api.openai.com/v1/chat/completions`)
- `COACH_API_KEY`
- `COACH_MODEL` (default: `gpt-4o-mini`)

---

## Building from Source

### Prerequisites
- **Node.js 24+ (LTS)** *(tested on Node 24 & Node 26 Active LTS)*
- **Go 1.27+** (pure Go SQLite via `modernc.org/sqlite` — no CGO required)

### Build the Single Embedded Executable
```bash
npm install
npm run build:server
./server/scales-and-squares serve --http=0.0.0.0:8090
```

### Local Development (Hot Reload)
Run PocketBase in one terminal and Vite in another (Vite proxies `/api` and `/_` to `http://127.0.0.1:8090`):

```bash
# Terminal 1 — PocketBase Go backend
cd server && go run . serve --http=127.0.0.1:8090

# Terminal 2 — Vite frontend with HMR
npm run dev
```

---

## Project Structure

```text
├── src/
│   ├── components/         # Tavern Hub, Settings Drawer, Share QR, Tutorials, Leaderboards
│   ├── games/
│   │   ├── chess/          # Stockfish hook, classic SVG pieces, plain-English move analysis
│   │   ├── reversi/        # Pure rules engine, alpha-beta AI worker, Board UI
│   │   ├── connect4/       # Pure rules engine, alpha-beta AI worker, Board UI
│   │   └── checkers/       # Pure rules engine, alpha-beta AI worker, Board UI
│   ├── hooks/              # WebLLM Coach, Kokoro/UK TTS, PocketBase Auth & Realtime
│   └── lib/                # PocketBase client, localStorage helpers, Web Audio SFX
├── server/
│   ├── main.go             # PocketBase bootstrap & embedded SPA handler
│   ├── embed.go            # //go:embed all:web/dist
│   ├── schema.go           # Auto-created PocketBase collections & indexes
│   ├── games_logic.go      # Server-side Go engines for Reversi, Connect Four, Checkers
│   └── routes.go           # /api/ss/* authenticated multiplayer, Elo & coach endpoints
├── scripts/build-server.mjs
├── Dockerfile
└── docker-compose.yml
```

---

## License

[MIT](LICENSE) — © Dragontek Software
