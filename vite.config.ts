import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  // CSP で data: を許可しないため、小さなフォントもインライン化しない
  build: { assetsInlineLimit: 0 },
});
