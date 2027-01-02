# AGENTS.md — Scales & Squares Engineering & Product Guide

This document captures the architecture, product rules, and coding standards for **Scales & Squares** by **Dragontek Software** (`github.com/dragontek/scales-and-squares`). AI assistants and contributors should follow these conventions on all changes.

---

## 1. Brand & UX Standards

- **Name & Attribution:** **Scales & Squares** (plural) — **by Dragontek Software** (MIT open-source).
- **Visual Theme:** Old English pub & medieval dragon tabletop aesthetic (dark walnut wood, antique brass `#c89b3c`, green baize, dragon shield crest).
- **Mobile-First Layout:**
  - Keep the Tavern Hub zero-scroll above the fold on mobile (compact top bar → 4-game tab bar → single focused card with `Play` / `Online PvP` / `Leaderboard`).
  - Buttons, tabs, segmented controls, and badges must stay single-line (`white-space: nowrap`) and never awkwardly wrap words on narrow screens.
  - Slide-out in-game settings use the right-side `<dialog>` drawer (`SettingsDrawer.tsx`).
  - Avoid redundant status chrome (e.g., hide engine status badges once ready; let pull-to-refresh handle manual refreshes).

---

## 2. Architecture & Directory Structure

- **Single Self-Contained Executable:**
  - `server/` is a Go 1.27+ module extending **PocketBase** (`github.com/pocketbase/pocketbase`) with pure-Go SQLite (`modernc.org/sqlite`, `CGO_ENABLED=0`).
  - `server/embed.go` embeds `server/web/dist/` (copied from Vite's `dist/` by `npm run build:server`) and serves the PWA with SPA fallback while preserving `/api/*` and `/_/*`.
  - Collections (`users` extensions, `games`, `matchmaking_queue`, `leaderboard_stats`) are auto-created on startup in `server/schema.go`.
  - All online mutations (`create-room`, `join-room`, `challenge-winner`, `queue-matchmake`, `cancel-matchmake`, `submit-move`, `resign-game`, `record-ai-result`, `online-coach`) run in-process under `/api/ss/*` (`server/routes.go`) with PocketBase auth (`apis.RequireAuth()`). Direct client writes to game/leaderboard tables remain disabled (`null` rules).
- **Frontend (`src/`):**
  - React 19 + Vite + TypeScript + **Tailwind CSS v4** + **shadcn/ui** primitives (`src/components/ui/`) + **Lucide** icons (`lucide-react`). Avoid raw Unicode/emoji glyphs for UI chrome; use `lucide-react` icons and `src/components/ui/*` components (`Button`, `Badge`, `Input`, `Select`, `Switch`, `TavernDialog`, `Card`, `Separator`) for visual consistency.
  - **Node.js 24+ LTS compatible** (`"engines": { "node": ">=24.0.0" }`), CI & Docker build on Node 26 Active LTS.
  - `src/lib/pocketbase.ts` defaults to `window.location.origin` when embedded (or `VITE_POCKETBASE_URL` when hosted separately).
  - **Game Isolation:** Every game lives under `src/games/<name>/`:
    - `src/games/chess/` — `useStockfish.ts`, `pieces.tsx` (Chess.com Classic SVG Staunton pieces), `analysis.ts`.
    - `src/games/reversi/`, `src/games/connect4/`, `src/games/checkers/` — pure rules (`engine.ts`), alpha-beta AI (`ai.ts`, `ai.worker.ts`), and React UI (`Board.tsx`).
  - Keep Go game rules in `server/games_logic.go` strictly synchronized with the JSON state shapes in `src/games/*/engine.ts`.

---

## 3. Core Product & Gameplay Rules

- **100% Offline-First PWA:**
  - All 4 games (Stockfish WASM `public/stockfish/stockfish-19-lite-single.*`, tabletop AI workers, Pass-and-Play), Local WebLLM Coach, UK System/Kokoro TTS, tutorials, and synthesized Web Audio SFX (`src/lib/soundEffects.ts`) must work completely offline.
  - Keep `vite.config.ts` Workbox `navigateFallbackDenylist: [/^\/api\//, /^\/_\//]` intact, and never precache heavy WebLLM/Kokoro/ONNX WASM chunks (cache them on demand with `CacheFirst`).
- **Account-Gated Online Mode (No Guest Sessions):**
  - **Signed Out = Offline Mode** (Practice & Pass-and-Play, no anonymous/guest accounts).
  - **Signed In (Email/Password, Google, or Apple OAuth2) = Online Mode** (Ranked Solo, Online PvP Rooms, QR Share, Spectators, Challenge the Winner, Quick Match, Cross-Device Recent Rooms, Leaderboards).
- **Game Integrity (Ranked vs. Practice):**
  - **Ranked Solo (Online):** Counts on leaderboards; **Undo**, **AI Coach**, and **Eval** are disabled/hidden.
  - **Practice / Offline:** Unranked; **Undo**, **AI Coach**, and **UK Voice** are enabled.
  - **Difficulty Selection:** Difficulty (and Practice vs. Ranked mode, defaulting to Practice) is chosen in the Tavern Hub before starting a game; no in-game difficulty selector is exposed.
  - **PvP Leaderboard Anti-Boosting (`server/routes.go`):**
    - Only **Quick Match** games are rated and recorded on PvP leaderboards; **Private Room Code** games and **Challenge the Winner** rematches are always friendly/unrated (`isRated: false`).
    - Resigning before **6 moves** (`minMovesForRatedResign`) aborts the game (`status: "abandoned"`, `endReason: "aborted"`) with no win, loss, or rating change.
    - Cap rated games between the same pair of accounts to **3 per 24 hours**, prefer avoiding immediate Quick Match rematches (5-minute cooldown), and play same-IP Quick Match pairings as unrated friendly matches.
- **Beginner-Friendly AI & Coaching:**
  - **Plain-English Coaching:** Never show or speak raw algebraic notation (`Bxh3`, `Nxe5`, `O-O`) in Coach comments, prompts, or badges — always translate to natural English piece + square phrases (`src/games/chess/analysis.ts`).
  - **UK Voice & Mobile Audio:** Default to instant `en-GB` system speech (`speechSynthesis`) with optional on-demand Kokoro-82M neural UK voices (`bm_george` default). Always unlock `AudioContext` synchronously inside user tap/move handlers for mobile PWAs.
  - **Approachable Beginner/Easy AI:** Keep Beginner (Chess) and Easy (Reversi, Connect Four, Checkers) genuinely beatable for new players via controlled slip/randomness rates.
- **State Persistence:**
  - Persist navigation, settings, solo game boards/undo histories, active online room IDs, and recent/host-created rooms in `localStorage`.
  - Auto-resume active games on refresh (skipping the splash screen) and re-fetch active online rooms on `document.visibilitychange` for mobile PWA reliability.

---

## 4. Security, Code Quality & Release Policies

- **Zero CRITICAL / HIGH Vulnerability Gate (Enforced on `main`):**
  - Security scans run on both `develop` and `main`, while **blocking/failing gates are scoped to `main` (and PRs targeting `main`)** so Dependabot and security-fix PRs can always merge into `develop`:
    - **PR Dependency Review** (`actions/dependency-review-action`) fails PRs targeting `main` on `high` or `critical` severity.
    - **Trivy** (`aquasecurity/trivy-action`) uploads full SARIF (`CRITICAL,HIGH,MEDIUM`) to GitHub Security on all branches, reports findings non-blocking on `develop`, and fails the build (`exit-code: 1`) on fixable `CRITICAL` or `HIGH` vulnerabilities on `main` / PRs into `main`.
    - **Go Vulnerability Check** (`govulncheck ./...`) warns on `develop` and fails builds/PRs targeting `main` on any reachable Go CVE.
- **Static Analysis & Code Quality (Required Checks):**
  - **Frontend:** `npm run build` (`tsc -b && vite build`) and `npm run lint` (`oxlint src`) must pass with 0 errors.
  - **Backend (Go):** `go vet ./...`, `CGO_ENABLED=0 go build`, and `npm run build:server` must pass cleanly.
  - **CodeQL SAST:** Runs on `javascript-typescript` and `go` for every push, PR, and weekly schedule.
- **Supply Chain & Secrets:**
  - **SBOM:** Anchore SPDX JSON (`scales-and-squares.spdx.json`) is generated on every security run and attached to every GitHub Release alongside `checksums.txt`.
  - **Dependabot:** Automated vulnerability alerts, security fixes, and weekly version-update PRs targeting `develop` (`npm`, `gomod`, `docker`, `github-actions`).
  - **Secret Scanning & Push Protection:** Enabled on the repository; never commit `.env*` secrets, API keys, `server/pb_data/`, or compiled executables.
- **Git Workflow & Semantic Releases:**
  - **Branching model:** Never push directly to `main` (enforced for all users including admins). Day-to-day work happens on `develop` (repo owner may push directly; all other contributors branch off `develop` and open PRs into `develop`).
  - **Releases:** Merging `develop` → `main` via Pull Request automatically triggers **Semantic Release** (`.github/workflows/release.yml`), creating the next `vX.Y.Z` tag and GitHub Release with all 7 multi-arch `.zip` binaries, `checksums.txt`, SPDX SBOM, and `linux/amd64` + `linux/arm64` Docker images on GHCR.
  - Use **atomic commits** with **Conventional Commit** messages (`feat(scope):`, `fix(scope):`, `refactor(scope):`, `chore(scope):`, `docs:`) — commit types drive semantic version bumps (`fix`/`perf`/`refactor` → patch, `feat` → minor, `!` / `BREAKING CHANGE:` → major).
