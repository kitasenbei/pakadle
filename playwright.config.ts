import { defineConfig, devices } from '@playwright/test'

const PORT = 8100
export const RECOVERY_KEY = 'e2e-recovery-key'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run build -w frontend && node --import tsx backend/src/server.ts',
    url: `http://localhost:${PORT}/healthz`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: String(PORT),
      ADMIN_TOKEN: RECOVERY_KEY,
      DATABASE_PATH: ':memory:',
      STATIC_DIR: 'frontend/dist',
      PUBLIC_URL: `http://localhost:${PORT}`,
    },
  },
})
