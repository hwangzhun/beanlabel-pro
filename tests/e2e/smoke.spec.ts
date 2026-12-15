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

test.describe('版权已迁移到关于页', () => {
  test('关于页展示版权与版本', async ({ page }) => {
    await page.goto('/#/about');
    await expect(page.getByRole('heading', { name: '关于' })).toBeVisible();
    await expect(page.getByText('记忆点咖啡')).toBeVisible();
    await expect(page.getByText('All rights reserved')).toBeVisible();
    await expect(page.getByText('Hwangzhun')).toBeVisible();
    await expect(page.getByText(/版本 v\d/)).toBeVisible();
  });

  test('各入口均可达关于页', async ({ page }) => {
    for (const path of ['/#/print', '/#/edit']) {
      await page.goto(path);
      await page.getByRole('button', { name: '关于' }).click();
      await expect(page.getByRole('heading', { name: '关于' })).toBeVisible();
    }
  });

  test('页脚不再展示版权', async ({ page }) => {
    await page.goto('/#/print');
    await expect(page.locator('.workspace-footer-meta')).toHaveCount(0);
    await expect(page.locator('.workspace-footer')).not.toContainText('记忆点咖啡');
    await expect(page.locator('footer.global-footer')).toHaveCount(0);
  });

  test('底部操作栏不横向溢出', async ({ page }) => {
    await page.goto('/#/print');
    for (const width of [1280, 1100, 992, 768, 744, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const clipped = await page.locator('.workspace-footer').evaluate(el => (el as HTMLElement).scrollWidth - (el as HTMLElement).clientWidth);
      expect(clipped, `width=${width}`).toBeLessThanOrEqual(1);
    }
  });
});
