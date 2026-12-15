import { defineConfig } from '@playwright/test';

// 开发端口：与 vite.config.ts 的 DEFAULT_DEV_PORT 保持一致，可用 VITE_PORT 覆盖。
// 不要改回 2000/2001 —— Windows 上这两个端口可能被 Hyper-V/WSL/Docker 成段预留。
const DEV_PORT = Number(process.env.VITE_PORT || 18080);
const BASE_URL = `http://127.0.0.1:${DEV_PORT}`;

// E2E 测试：需先安装浏览器（npx playwright install chromium）。
// 默认连接本机 dev:full 启动的前后端；CI 中由 webServer 自动拉起。
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev:full',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120000,
  },
});
