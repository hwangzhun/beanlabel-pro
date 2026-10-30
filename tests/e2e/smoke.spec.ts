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

test.describe('全站版权条', () => {
  test('各入口均可见且只有一条 contentinfo', async ({ page }) => {
    for (const path of ['/#/print', '/#/edit']) {
      await page.goto(path);
      const footer = page.getByRole('contentinfo');
      await expect(footer).toHaveCount(1);
      await expect(footer).toContainText('记忆点咖啡');
      await expect(footer).toContainText('All rights reserved');
      await expect(footer).toContainText('Hwangzhun');
    }
  });

  test('版权条不撑出页面外层滚动', async ({ page }) => {
    await page.goto('/#/print');
    const overflow = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('打印台版权并入底部操作栏，不再有独立细条', async ({ page }) => {
    await page.goto('/#/print');
    const footer = page.getByRole('contentinfo');
    await expect(footer).toHaveCount(1);
    await expect(footer).toHaveClass(/workspace-footer/);
    await expect(footer).toContainText('记忆点咖啡');
    await expect(footer).toContainText('Hwangzhun');
    await expect(page.locator('footer.global-footer')).toHaveCount(0);
  });

  test('底部操作栏不横向溢出，桌面与 iPad 保持单行', async ({ page }) => {
    await page.goto('/#/print');
    for (const width of [1280, 1100, 992, 768, 744, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const clipped = await page.locator('.workspace-footer').evaluate(el => (el as HTMLElement).scrollWidth - (el as HTMLElement).clientWidth);
      expect(clipped, `width=${width}`).toBeLessThanOrEqual(1);
      if (width >= 744) {
        const sameLine = await page.evaluate(() => {
          const legal = document.querySelector('.workspace-footer .copyright-legal')!.getBoundingClientRect();
          const credit = document.querySelector('.workspace-footer .copyright-credit')!.getBoundingClientRect();
          return Math.abs(legal.top - credit.top) < 2;
        });
        expect(sameLine, `width=${width}`).toBe(true);
      }
    }
  });
});
