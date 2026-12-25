import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 4173);
const phone = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  workers: 4,
  use: { channel: process.env.WEBKIT ? undefined : 'chrome', browserName: process.env.WEBKIT ? 'webkit' : 'chromium', baseURL: `http://localhost:${PORT}` },
  webServer: { command: `node node_modules/vite/bin/vite.js preview --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: true },
  projects: [
    { name: 'small phone', use: { ...phone, viewport: { width: 360, height: 640 } } },
    { name: 'tall phone', use: { ...phone, viewport: { width: 412, height: 915 } } },
  ],
});
