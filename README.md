# Chess PWA — Offline Stockfish + Local AI Coach

An open-source, offline-first chess Progressive Web App built with React, Vite, TypeScript, Stockfish WASM, and an optional on-device WebLLM AI Coach.

## Features
- **Offline Player vs. Computer**: Powered by `stockfish-19-lite-single.wasm` (~1.8 MB) running in a Web Worker — no COOP/COEP headers required and precached by the PWA service worker.
- **5 Difficulty Presets**: Beginner, Casual, Intermediate, Advanced, and Master mapped to Stockfish `Skill Level` and search `depth`.
- **Classic Board & Shaded Staunton Pieces**: Tournament green (`#769656`) and warm cream (`#eeeed2`) board with custom inline SVG pieces, drag-and-drop, and tap-to-move legal indicators.
- **Full Chess Rules**: Powered by `chess.js` in a persistent ref for accurate Undo, checkmate, stalemate, insufficient material, threefold repetition, and 50-move draw detection.
- **Optional On-Device AI Coach**: Lazy-loaded `@mlc-ai/web-llm` (`Llama-3.2-1B-Instruct-q4f16_1-MLC`) running locally via WebGPU inside a Web Worker for concise, 1-sentence move commentary. Never auto-downloaded until requested.

## Local Development
```bash
npm install
npm run dev
```

## Production Build & Offline Preview
```bash
npm run build
npm run preview
```

## Deployment
Pushes to `main` automatically build and deploy to GitHub Pages via `.github/workflows/deploy.yml` with `VITE_BASE_PATH` set to `/<repo-name>/`.
