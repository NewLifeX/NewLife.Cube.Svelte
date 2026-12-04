/**
 * 多语言即时切换（《皮肤功能清单》§6.3 J-01）
 */
import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('多语言', () => {
  test('切换英文后 html lang 与菜单/列头同步', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    const table = page.getByTestId('data-table');
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader', { name: '名称', exact: true })).toBeVisible();
    await expect(page.locator('nav.side-menu').first()).toContainText('系统管理');

    await page.getByTestId('language-switch').selectOption('en-US');
    await page.waitForFunction(() => document.documentElement.lang === 'en-US');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: '名称', exact: true })).toHaveCount(0);
    await expect(page.locator('nav.side-menu').first()).toContainText('System');
    await expect(page.locator('nav.side-menu').first()).not.toContainText('系统管理');

    await page.getByTestId('language-switch').selectOption('zh-CN');
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(table.getByRole('columnheader', { name: '名称', exact: true })).toBeVisible();
  });
});
