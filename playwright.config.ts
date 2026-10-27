import { defineConfig } from '@playwright/test';

// E2E 测试：需先安装浏览器（npx playwright install chromium）。
// 默认连接本机 dev:full 启动的前后端；CI 中由 webServer 自动拉起。
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:2000',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev:full',
    url: 'http://127.0.0.1:2000',
    reuseExistingServer: true,
    timeout: 120000,
  },
});
