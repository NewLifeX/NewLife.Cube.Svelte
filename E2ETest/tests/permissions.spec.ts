/**
 * 角色菜单差异（《皮肤功能清单》§6.3 G-02）
 */
import { expect, test } from '@playwright/test';
import { BASE_URL, login, pageDelete, uniqueName } from './helpers';

test.describe('角色与权限', () => {
  test('受限账号菜单受限且直接访问实体页被拒', async ({ page, browser }) => {
    test.setTimeout(120_000);
    await login(page);
    const name = uniqueName('e2e6_low');
    const created = await page.request.post('/api/Admin/User', {
      data: { Name: name, Password: 'admin123', DisplayName: 'E2E受限账号', Sex: 1, Enable: true, RoleId: 3 },
    });
    const user = (await created.json()).data;

    const context = await browser.newContext({ baseURL: BASE_URL });
    try {
      const low = await context.newPage();
      await login(low, name, 'admin123');

      const menu = low.locator('nav.side-menu').first();
      await expect(menu.locator('a').first()).toBeVisible();
      await expect(menu.locator('a[href="/Admin/User"]')).toHaveCount(0);
      await expect(menu.locator('a[href="/Admin/Role"]')).toHaveCount(0);

      // 直接访问用户管理：接口 403，页面不给列表也不给新增入口
      await low.goto('/Admin/User');
      await expect(low.getByTestId('data-table')).toHaveCount(0);
      await expect(low.locator('main').getByText(/没有查看权限|页面元数据加载失败/).first()).toBeVisible({ timeout: 15_000 });
      await expect(low.getByTestId('add-button')).toHaveCount(0);
    } finally {
      await context.close();
      await pageDelete(page, `/api/Admin/User/${user.id}`);
    }
  });
});
