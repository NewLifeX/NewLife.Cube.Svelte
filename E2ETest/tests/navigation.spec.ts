import { expect, test } from '@playwright/test';
import { collectPageErrors, login } from './helpers';

test.describe('导航与布局', () => {
  test('工作台展示真实聚合数据与系统信息', async ({ page }) => {
    const errors = collectPageErrors(page);
    await login(page);
    await expect(page.getByRole('heading', { level: 2 })).toContainText('管理员');
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.getByText('性能监控')).toBeVisible();
    await expect(page.getByText('系统信息')).toBeVisible();
    await expect(page.getByText('快捷入口')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('侧栏叶子菜单图标按语义区分', async ({ page }) => {
    await login(page);
    const menu = page.locator('nav.side-menu').first();
    await expect(menu.getByText('系统管理', { exact: true })).toBeVisible();
    // 展开两个根菜单，叶子项才会渲染
    await menu.getByRole('button', { name: /系统管理/ }).first().click();
    await menu.getByRole('button', { name: /魔方管理/ }).first().click();

    const icons = await menu.locator('a.menu-row').evaluateAll((items) =>
      items.map((el) => {
        const label = (el.querySelector('.menu-label')?.textContent || el.textContent || '').trim();
        const name = el.querySelector('svg[data-icon]')?.getAttribute('data-icon') || '';
        return { label, name };
      }),
    );

    expect(icons.length).toBeGreaterThanOrEqual(10);
    const missing = icons.filter((item) => !item.name).map((item) => item.label);
    expect(missing, `缺少图标的菜单：${missing.join('、')}`).toEqual([]);
    const distinct = new Set(icons.map((item) => item.name)).size;
    expect(distinct).toBeGreaterThanOrEqual(Math.ceil(icons.length / 2));
  });

  test('Ctrl+K 菜单搜索可按名称定位并跳转', async ({ page }) => {
    await login(page);
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: '搜索菜单' });
    await expect(dialog).toBeVisible();

    await page.getByTestId('menu-search-input').fill('用户');
    const results = page.getByTestId('menu-search-results');
    const target = results.locator('button[data-menu-url="/Admin/User"]');
    await expect(target).toBeVisible();
    await target.click();
    await page.waitForURL('**/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
  });

  test('点击搜索按钮同样打开菜单搜索', async ({ page }) => {
    await login(page);
    await page.getByTestId('menu-search-trigger').click();
    await expect(page.getByRole('dialog', { name: '搜索菜单' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: '搜索菜单' })).toHaveCount(0);
  });

  test('多标签页累积、关闭与关闭全部', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
    await page.goto('/Admin/Role');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const strip = page.getByTestId('tab-strip');
    await expect(strip).toBeVisible();
    await expect(strip.getByRole('button', { name: '用户' })).toBeVisible();
    await expect(strip.getByRole('button', { name: '角色' })).toBeVisible();

    await strip.getByRole('button', { name: '关闭全部' }).click();
    await page.waitForURL((url) => url.pathname === '/');
  });

  test('深色主题切换并持久化', async ({ page }) => {
    await login(page);
    await page.getByTestId('theme-toggle').click();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);

    await page.reload();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);
    const theme = await page.evaluate(() => localStorage.getItem('cube-svelte.theme'));
    expect(theme).toBe('dark');
  });

  test('界面语言写入 localStorage 并作为 Accept-Language 下发', async ({ page }) => {
    await login(page);
    const select = page.getByTestId('language-switch');
    const values = await select.locator('option').evaluateAll((options) => options.map((item) => (item as HTMLOptionElement).value));
    const target = values.find((value) => value.toLowerCase().startsWith('en')) || values[1];

    const request = page.waitForRequest((req) => req.url().includes('/Cube/Site') && req.method() === 'GET');
    await select.selectOption(target);
    const sent = await request;
    expect(sent.headers()['accept-language']).toBe(target);
    // 语言切换会整页刷新，localStorage 保留偏好
    await page.waitForLoadState('domcontentloaded');
    expect(await page.evaluate(() => localStorage.getItem('cube-language'))).toBe(target);
  });

  test('工作台卡片可隐藏、保存并重置布局', async ({ page }) => {
    await login(page);
    await page.getByRole('button', { name: '编辑布局' }).click();
    await expect(page.getByRole('button', { name: '保存' })).toBeVisible();
    await expect(page.getByRole('button', { name: '重置' })).toBeVisible();

    const systemCard = page.locator('[data-widget="SysInfo"]');
    await expect(systemCard).toBeVisible();
    await systemCard.getByRole('button', { name: '隐藏' }).click();
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();
    await expect(page.getByRole('button', { name: /系统信息（点击恢复）/ })).toBeVisible();

    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();

    await page.getByRole('button', { name: '重置' }).click();
    await expect(page.getByText('布局已重置')).toBeVisible();
    await expect(page.locator('[data-widget="SysInfo"]')).toBeVisible();
  });

  test('用户菜单提供个人资料与安全设置入口', async ({ page }) => {
    await login(page);
    await page.getByTestId('user-menu').click();
    await expect(page.getByRole('button', { name: '个人资料' })).toBeVisible();
    await expect(page.getByRole('button', { name: '安全中心' })).toBeVisible();
    await page.getByRole('button', { name: '个人资料' }).click();
    await page.waitForURL('**/account/profile');
    await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible();
  });
});
