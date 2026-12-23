import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', fullyParallel: true, workers: 2, timeout: 60000, reporter: 'list',
  use: { baseURL: 'http://localhost:5173' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 860 } } },
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true } },
  ],
  webServer: [
    { command: 'pnpm dev --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: true },
    { command: 'DATA_DIR=$(mktemp -d) pnpm --filter server start', url: 'http://127.0.0.1:3001/api/health', reuseExistingServer: true },
  ],
});
