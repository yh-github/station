import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  plugins: [VitePWA({
    // The new version is fetched in the background and used from the next launch,
    // so an update never interrupts a level.
    registerType: 'prompt',
    injectRegister: 'script-defer',
    workbox: { globPatterns: ['**/*.{html,js,css,svg,png}'], globIgnores: ['station.html'] },
    manifest: {
      id: 'station',
      name: 'Station bus riddles',
      short_name: 'Station',
      description: 'Pure logic bus puzzles. No timers, no boosters.',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#23272e',
      theme_color: '#23272e',
      categories: ['games', 'puzzle'],
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
  })],
  test: { include: ['tests/*.test.ts'] },
});
