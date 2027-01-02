import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const base = process.env.VITE_BASE_PATH ?? '/'

// https://vite.dev/config/
export default defineConfig({
  base,
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8090',
      '/_': 'http://127.0.0.1:8090',
    },
  },
  worker: {
    format: 'es',
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'pwa-icon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'stockfish/stockfish-19-lite-single.js',
        'stockfish/stockfish-19-lite-single.wasm',
      ],
      manifest: {
        id: base,
        name: 'Scales & Squares — Pub Board Game Hub',
        short_name: 'Scales & Squares',
        description:
          'Old English pub tabletop PWA: Chess, Reversi, Connect Four, and Checkers — offline AI, Local AI Coach, and online multiplayer.',
        start_url: base,
        scope: base,
        theme_color: '#1b140f',
        background_color: '#1b140f',
        display: 'standalone',
        orientation: 'portrait-primary',
        categories: ['games', 'entertainment'],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'pwa-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // Never intercept PocketBase API or Admin UI routes in the PWA service worker
        navigateFallbackDenylist: [/^\/api\//, /^\/_\//],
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
