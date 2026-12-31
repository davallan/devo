import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'shortcut-read-192x192.png',
        'shortcut-reflect-192x192.png',
        'shortcut-pray-192x192.png',
        'shortcut-bible-192x192.png',
      ],
      manifest: {
        name: 'Devo — Daily Word & Prayer',
        short_name: 'Devo',
        description: 'Daily Bible reading schedule with Berean Standard Bible (BSB) text and audio, plus a personal markdown prayer list.',
        theme_color: '#121110',
        background_color: '#121110',
        display: 'fullscreen',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Read',
            short_name: 'Read',
            description: "Open today's daily Bible reading",
            url: '/read',
            icons: [
              {
                src: 'shortcut-read-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
          {
            name: 'Reflect',
            short_name: 'Reflect',
            description: "Write or review today's reflection",
            url: '/reflect',
            icons: [
              {
                src: 'shortcut-reflect-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
          {
            name: 'Pray',
            short_name: 'Pray',
            description: 'Open your personal prayer list',
            url: '/pray',
            icons: [
              {
                src: 'shortcut-pray-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
          {
            name: 'Bible',
            short_name: 'Bible',
            description: 'Browse and read the full Bible',
            url: '/bible',
            icons: [
              {
                src: 'shortcut-bible-192x192.png',
                sizes: '192x192',
                type: 'image/png',
              },
            ],
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
        globIgnores: ['semantic/**', 'graph/**', '**/semanticSearchWorker*.js', '**/ort-wasm*'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: /\/graph\/bible-graph-v\d+\.json(\?.*)?$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bible-graph-map-cache',
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /\/assets\/maplibre-gl-worker-[^/]+\.mjs$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bible-map-worker-cache',
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 90, // 90 days
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/bible\.helloao\.org\/api\/(?!.*\/complete(?:\.simple)?\.json$).*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bsb-api-cache',
              expiration: {
                maxEntries: 400,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /\/assets\/(?:semanticSearchWorker-[^/]+\.js|ort-wasm[^/]+)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'semantic-worker-cache',
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 60 * 60 * 24 * 90, // 90 days
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules\/(react|react-dom|scheduler|@tanstack\/react-router|@tanstack\/react-query)\//,
              priority: 30,
            },
            {
              name: 'firebase-firestore',
              test: /node_modules\/(@firebase\/firestore|@grpc|protobufjs)\//,
              priority: 26,
            },
            {
              name: 'firebase-vendor',
              test: /node_modules\/(@?firebase|idb)\//,
              priority: 25,
            },
            {
              name: 'shaders-vendor',
              test: /node_modules\/@paper-design\/shaders/,
              priority: 25,
            },
            {
              name: 'bible-api',
              test: /node_modules\/free-use-bible-api\//,
              priority: 25,
            },
            {
              name: 'codemirror-vendor',
              test: /node_modules\/(@codemirror|@lezer|cm6-)\//,
              priority: 25,
            },
            {
              name: 'lexical-vendor',
              test: /node_modules\/(lexical|@lexical)\//,
              priority: 25,
            },
            {
              name: 'mdxeditor-vendor',
              test: /node_modules\/@mdxeditor\//,
              priority: 25,
            },
            {
              name: 'ui-vendor',
              test: /node_modules\/(@radix-ui|vaul|lucide-react|clsx|tailwind-merge|class-variance-authority)\//,
              priority: 20,
            },
          ],
        },
      },
    },
  },
})
