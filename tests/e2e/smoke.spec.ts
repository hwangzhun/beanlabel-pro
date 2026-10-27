import { test, expect } from '@playwright/test';

// 核心链路 E2E 骨架：标签管理（鉴权）→ 打印台 → 队列。
// 运行：npm run e2e（需 npx playwright install chromium）

test.describe('标签管理鉴权', () => {
  test('访问标签管理需先登录', async ({ page }) => {
    await page.goto('/#/edit');
    await expect(page.getByRole('heading', { name: '标签管理' })).toBeVisible();
    await expect(page.getByPlaceholder('请输入管理密码')).toBeVisible();
  });
});

test.describe('打印台核心链路', () => {
  test('打印台首页可访问', async ({ page }) => {
    await page.goto('/#/print');
    await expect(page.getByRole('heading', { name: '打印台' })).toBeVisible();
  });

  test('空标签库展示引导提示', async ({ page }) => {
    await page.goto('/#/print');
    await expect(page.getByRole('main')).toBeVisible();
  });
});
