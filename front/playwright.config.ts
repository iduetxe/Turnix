import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${String(PORT)}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm build && pnpm preview --host 127.0.0.1 --port ${String(PORT)} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Configuración ficticia: Firebase Auth y el back se simulan con page.route (tests/e2e/support/auth.ts).
    env: {
      VITE_APP_ENV: 'e2e',
      VITE_FIREBASE_API_KEY: 'e2e-api-key-ficticia',
      VITE_FIREBASE_AUTH_DOMAIN: 'turnix-e2e.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'turnix-e2e',
      VITE_FIREBASE_AUTH_EMULATOR_URL: '',
    },
  },
});
