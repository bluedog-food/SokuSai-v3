import { defineConfig } from '@playwright/test';
import { E2E } from './tests/e2e/config.ts';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  use: { baseURL: E2E.origin },
  // CSP は本番ビルドでだけ付くため、ビルド済みのサーバーを検査する（事前に pnpm build が必要）
  webServer: {
    command: 'node tests/e2e/server.ts',
    url: `${E2E.origin}/healthz`,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
