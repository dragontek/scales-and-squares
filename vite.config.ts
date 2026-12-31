import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const base = process.env.VITE_BASE_PATH ?? '/'

// https://vite.dev/config/
export default defineConfig({
  base,
  worker: {
    format: 'es',
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'pwa-icon.svg',
        'stockfish/stockfish-19-lite-single.js',
        'stockfish/stockfish-19-lite-single.wasm',
      ],
      manifest: {
        name: 'Offline Chess & Local AI Coach',
        short_name: 'Chess PWA',
        description: 'Offline-first chess against Stockfish WASM with an optional on-device WebLLM AI Coach.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait-primary',
        icons: [
          {
            src: 'pwa-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Allow caching stockfish-19-lite-single.wasm (~1.8 MB) for full offline play
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}'],
        // Keep optional WebLLM & Kokoro TTS runtimes out of initial precache; cache on demand instead
        globIgnores: [
          '**/coach.worker*.js',
          '**/tts.worker*.js',
          '**/lib-*.js',
          '**/ort-wasm-*.wasm',
        ],
        runtimeCaching: [
          {
            urlPattern:
              /assets\/((coach\.worker|tts\.worker|lib)-.*\.js|ort-wasm-.*\.wasm)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ai-worker-runtime',
              expiration: {
                maxEntries: 6,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
    }),
  ],
})
