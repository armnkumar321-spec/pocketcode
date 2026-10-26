import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Never reload silently: a waiting worker must not cost anyone a buffer (Blueprint §14).
      registerType: 'prompt',
      // Registered from features/pwa/UpdatePrompt.tsx so the update prompt can drive it.
      injectRegister: false,
      includeAssets: ['icon.svg', 'theme-boot.js'],
      manifest: {
        name: 'PocketCode',
        short_name: 'PocketCode',
        description: 'Write, run and judge code on your phone.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // Precache the shell and every lazily loaded language chunk so editing works offline.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The API is never served from the cache (Blueprint §14): runs and auth need the network.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  build: {
    target: 'es2022',
  },
  // Same-origin API in dev and preview (cookies stay SameSite=Lax; production serves both from one domain).
  server: { proxy: { '/api': { target: process.env.API_URL ?? 'http://127.0.0.1:3000' } } },
  preview: { proxy: { '/api': { target: process.env.API_URL ?? 'http://127.0.0.1:3000' } } },
});
