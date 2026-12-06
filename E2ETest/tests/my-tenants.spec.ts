import { expect, test, type Page } from '@playwright/test';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:5186').replace(/\/+$/, '');

type TenantMode = 'normal' | 'slow' | 'error' | 'empty' | 'disabled';

let mode: TenantMode = 'normal';
let currentTenantId = 1;
let systemAdmin = true;
let switchMode: 'normal' | 'http400' = 'normal';
interface SwitchCall {
  query: string | null;
  tenantId: number;
  xTenant: string | null;
  body: string;
}
let switchCalls: SwitchCall[] = [];
let tenantRequestHeaders: Array<string | null> = [];
let authInfoRequestHeaders: Array<string | null> = [];

/** 当前租户会随 mock 切换变化，用于验证切换后的整页刷新 */
function tenantsPayload() {
  return {
    enableTenant: true,
    currentTenantId,
    tenantMode: currentTenantId === 0 ? 1 : 2,
    isSystemAdmin: systemAdmin,
    items: [
      {
        tenantId: 1,
        code: 't1',
        name: '测试租户',
        enable: true,
        tenantEnable: true,
        roleNames: '管理员',
        joinTime: '2026-01-01T08:00:00',
        isCurrent: currentTenantId === 1,
        canSwitch: true,
      },
      {
        tenantId: 2,
        code: 't2',
        name: '研发租户',
        enable: true,
        tenantEnable: true,
        roleNames: '成员',
        joinTime: '2026-02-01T09:30:00',
        isCurrent: currentTenantId === 2,
        canSwitch: true,
      },
      {
        tenantId: 3,
        code: 't3',
        name: '停用关系租户',
        enable: false,
        tenantEnable: true,
        roleNames: '访客',
        joinTime: '0001-01-01T00:00:00',
        isCurrent: false,
        // 与 TenantMembershipHelper.cs 一致：系统管理员只看租户是否启用，成员停用仍可切换
        canSwitch: systemAdmin,
      },
      {
        tenantId: 4,
        code: 't4',
        name: '停用租户',
        enable: true,
        tenantEnable: false,
        roleNames: '成员',
        joinTime: '2026-03-01T10:00:00',
        isCurrent: false,
        canSwitch: false,
      },
    ],
  };
}

/** 模拟服务端租户解析：有 X-Tenant 头时按编码覆盖 Cookie/会话中的当前租户 */
function tenantIdFromHeader(header: string | null) {
  if (!header) return currentTenantId;
  const item = tenantsPayload().items.find((row) => row.code === header);
  return item ? item.tenantId : 0;
}

function tenantsPayloadFor(header: string | null) {
  const effective = tenantIdFromHeader(header);
  const data = tenantsPayload();
  return { ...data, currentTenantId: effective, items: data.items.map((item) => ({ ...item, isCurrent: item.tenantId === effective })) };
}

function authInfoPayload(header: string | null = null) {
  const effective = tenantIdFromHeader(header);
  return {
    id: 1,
    name: 'admin',
    displayName: '管理员',
    roleName: '系统管理员',
    enableTenant: true,
    tenantId: effective,
    tenantName: effective === 0 ? '' : tenantsPayload().items.find((item) => item.tenantId === effective)?.name,
    isSystemAdmin: systemAdmin,
    tenants: tenantsPayload().items.filter((item) => item.canSwitch).map((item) => ({ id: item.tenantId, code: item.code, name: item.name })),
  };
}

const profilePayload = {
  id: 1,
  name: 'admin',
  displayName: '管理员',
  roleName: '系统管理员',
  sex: 1,
  mail: 'admin@example.com',
  mobile: '13800000000',
  enable: true,
  online: true,
  logins: 12,
  registerTime: '2025-01-01T08:00:00',
  lastLogin: '2026-01-01T08:00:00',
  lastLoginIP: '127.0.0.1',
};

async function installMocks(page: Page) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== BASE_URL) return route.abort();
    const path = url.pathname.toLowerCase();

    if (path === '/cube/site') {
      return route.fulfill({
        json: {
          code: 0,
          data: {
            name: 'Mock Cube',
            language: {
              current: 'zh-CN',
              default: 'zh-CN',
              options: [
                { name: 'zh-CN', nativeName: '简体中文', englishName: 'Simplified Chinese' },
                { name: 'en-US', nativeName: 'English', englishName: 'English' },
              ],
            },
            features: {},
          },
        },
      });
    }
    if (path === '/auth/info') {
      const header = route.request().headers()['x-tenant'] ?? null;
      authInfoRequestHeaders.push(header);
      return route.fulfill({ json: { code: 0, data: authInfoPayload(header) } });
    }
    if (path === '/admin/user/info') return route.fulfill({ json: { code: 0, data: profilePayload } });
    if (path === '/cube/menutree') return route.fulfill({ json: { code: 0, data: [] } });
    if (path === '/notify/count') return route.fulfill({ json: { code: 0, data: { count: 0 } } });
    if (path === '/notify/recent' || path === '/notify/incremental') return route.fulfill({ json: { code: 0, data: [] } });
    if (path === '/notify/streamticket') return route.fulfill({ json: { code: 0, data: { ticket: 'mock', expiresIn: 60 } } });
    if (path === '/notify/stream') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });

    if (path === '/auth/tenants') {
      tenantRequestHeaders.push(route.request().headers()['x-tenant'] ?? null);
      if (mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 1200));
      if (mode === 'error') return route.fulfill({ json: { code: 500, message: '租户加载失败', data: null } });
      if (mode === 'empty') {
        return route.fulfill({
          json: { code: 0, data: { enableTenant: true, currentTenantId: 1, tenantMode: 2, isSystemAdmin: false, items: [] } },
        });
      }
      if (mode === 'disabled') {
        return route.fulfill({
          json: { code: 0, data: { enableTenant: false, currentTenantId: 0, tenantMode: 0, isSystemAdmin: false, items: [] } },
        });
      }
      return route.fulfill({ json: { code: 0, data: tenantsPayloadFor(route.request().headers()['x-tenant'] ?? null) } });
    }

    if (path === '/auth/switchtenant') {
      // 按 ASP.NET Core 简单参数绑定模拟：只读 query，缺少 tenantId 时取默认值 0；忽略 JSON body
      const query = url.searchParams.get('tenantId');
      const target = query === null || query === '' ? 0 : Number(query);
      const body = route.request().postData() ?? '';
      switchCalls.push({
        query,
        tenantId: target,
        xTenant: route.request().headers()['x-tenant'] ?? null,
        body,
      });
      if (switchMode === 'http400') {
        return route.fulfill({ status: 400, json: { code: 400, message: '租户已停用，无法切换', data: false } });
      }
      if (target !== 0) {
        const item = tenantsPayload().items.find((row) => row.tenantId === target);
        if (!item || !item.canSwitch) {
          return route.fulfill({ json: { code: 1, message: 'Tenant is not allowed', data: false } });
        }
      }
      currentTenantId = target;
      return route.fulfill({ json: { code: 0, message: 'ok', data: true } });
    }

    if (path.startsWith('/api/') || path.startsWith('/cube/') || path.startsWith('/auth/')) {
      return route.fulfill({ json: { code: 0, data: null } });
    }
    return route.continue();
  });
}

test.use({ baseURL: BASE_URL });

test.describe('我的租户（隔离 mock）', () => {
  test.beforeEach(async ({ context, page }) => {
    mode = 'normal';
    currentTenantId = 1;
    systemAdmin = true;
    switchMode = 'normal';
    switchCalls = [];
    tenantRequestHeaders = [];
    authInfoRequestHeaders = [];
    await context.addCookies([{ name: 'token', value: 'mock-token', url: BASE_URL }]);
    await installMocks(page);
  });

  test('展示全部租户，只允许后端允许的切换项，并在切换后刷新状态', async ({ page }) => {
    await page.goto('/account/tenants');

    await expect(page.getByTestId('tenants-table')).toBeVisible();
    await page.evaluate(() => localStorage.setItem('cube-tenant', 't1'));
    await expect(page.getByTestId('tenant-row-1')).toContainText('测试租户');
    await expect(page.getByTestId('tenant-row-2')).toContainText('研发租户');
    await expect(page.getByTestId('tenant-row-3')).toContainText('停用关系租户');
    await expect(page.getByTestId('tenant-row-4')).toContainText('停用租户');
    await expect(page.getByTestId('tenant-row-1')).toContainText('当前租户');
    await expect(page.getByTestId('tenant-row-3')).toContainText('成员已停用');
    await expect(page.getByTestId('tenant-row-4')).toContainText('租户已停用');
    await expect(page.getByTestId('tenant-row-4')).toContainText('不可切换');
    await expect(page.getByTestId('tenant-switch-1')).toHaveCount(0);
    await expect(page.getByTestId('tenant-switch-3')).toBeVisible();
    await expect(page.getByTestId('tenant-switch-4')).toHaveCount(0);

    await page.getByTestId('tenant-switch-2').click();
    await expect(page.getByTestId('tenant-current')).toContainText('研发租户');
    await expect(page.getByTestId('tenant-row-2')).toContainText('当前租户');
    await expect(page.getByTestId('tenant-switch-1')).toBeVisible();
    await expect.poll(() => tenantRequestHeaders.at(-1)).toBe('t2');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cube-tenant'))).toBe('t2');

    await expect(page.getByTestId('tenant-system-console')).toBeVisible();
    await page.getByTestId('tenant-system-console').click();
    await expect(page.getByTestId('tenant-current')).toContainText('管理后台');
    await expect(page.getByTestId('tenant-in-console')).toBeVisible();

    await expect.poll(() => tenantRequestHeaders.at(-1)).toBe(null);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cube-tenant'))).toBe(null);
    expect(switchCalls.map((item) => item.query)).toEqual(['2', '0']);
    expect(switchCalls.map((item) => item.xTenant)).toEqual(['t1', 't2']);
    expect(switchCalls.every((item) => !item.body)).toBe(true);
  });

  test('加载中显示明确状态', async ({ page }) => {
    mode = 'slow';
    await page.goto('/account/tenants');

    await expect(page.getByTestId('tenants-loading')).toBeVisible();
    await expect(page.getByTestId('tenants-table')).toBeVisible({ timeout: 6000 });
  });

  test('错误状态可重试，空状态与未开启多租户分别提示', async ({ page }) => {
    mode = 'error';
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-error')).toContainText('租户加载失败');

    mode = 'normal';
    await page.getByTestId('tenants-retry').click();
    await expect(page.getByTestId('tenants-table')).toBeVisible();

    mode = 'empty';
    await page.reload();
    await expect(page.getByTestId('tenants-empty')).toBeVisible();

    mode = 'disabled';
    await page.reload();
    await expect(page.getByTestId('tenants-disabled')).toContainText('未开启多租户');
  });

  test('个人中心摘要展示全部租户并提供进入我的租户入口', async ({ page }) => {
    await page.goto('/account/profile');

    await expect(page.getByTestId('profile-tenants')).toBeVisible();
    await expect(page.getByTestId('profile-current-tenant')).toContainText('测试租户');
    await expect(page.getByTestId('profile-tenant-3')).toContainText('停用关系租户');
    await expect(page.getByTestId('profile-tenant-3')).toContainText('已停用');
    await expect(page.getByTestId('profile-tenant-4')).toContainText('停用租户');
    await expect(page.getByTestId('profile-tenant-4')).toContainText('已停用');

    await page.getByRole('link', { name: '查看全部' }).click();
    await expect(page).toHaveURL(/\/account\/tenants$/);
    await expect(page.getByTestId('tenants-table')).toBeVisible();
  });

  test('个人中心摘要加载失败时显示重试', async ({ page }) => {
    mode = 'error';
    await page.goto('/account/profile');

    await expect(page.getByTestId('profile-tenants-error')).toBeVisible();
    await expect(page.getByTestId('profile-tenants-error')).toContainText('租户加载失败');
  });

  test('管理员可切换成员停用但租户启用的租户', async ({ page }) => {
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-table')).toBeVisible();
    await expect(page.getByTestId('tenant-switch-3')).toBeVisible();

    await page.getByTestId('tenant-switch-3').click();
    await expect(page.getByTestId('tenant-current')).toContainText('停用关系租户');
    expect(switchCalls.map((item) => item.query)).toEqual(['3']);
  });

  test('普通用户不可切换成员停用但租户启用的租户', async ({ page }) => {
    systemAdmin = false;
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-table')).toBeVisible();

    await expect(page.getByTestId('tenant-switch-2')).toBeVisible();
    await expect(page.getByTestId('tenant-switch-3')).toHaveCount(0);
    await expect(page.getByTestId('tenant-not-switchable-3')).toBeVisible();
    await expect(page.getByTestId('tenant-system-console')).toHaveCount(0);
  });

  test('页面 HTTP 400 切换失败显示服务端业务 message 且不重复提示', async ({ page }) => {
    switchMode = 'http400';
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-table')).toBeVisible();

    await page.getByTestId('tenant-switch-2').click();
    const alert = page.getByTestId('tenant-action-error');
    await expect(alert).toContainText('租户已停用，无法切换');
    await expect(alert).not.toContainText('Request failed');
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await expect(page.getByTestId('tenant-current')).toContainText('测试租户');
  });

  test('顶栏 HTTP 400 切换失败显示业务 message 且只提示一次', async ({ page }) => {
    switchMode = 'http400';
    await page.goto('/account/profile');
    await expect(page.getByTestId('profile-tenants')).toBeVisible();

    await page.getByTestId('user-menu').click();
    await page.getByTestId('user-tenant-2').click();
    const toasts = page.getByTestId('toast');
    await expect(toasts.filter({ hasText: '租户已停用，无法切换' })).toBeVisible();
    await expect(toasts).toHaveCount(1);
    await expect(toasts).not.toContainText('Request failed');
  });

  test('顶栏选择非零租户及管理员返回 0 时使用 query 并更新 X-Tenant', async ({ page }) => {
    await page.goto('/account/profile');
    await expect(page.getByTestId('profile-tenants')).toBeVisible();
    await page.evaluate(() => localStorage.setItem('cube-tenant', 't1'));

    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-tenant-0')).toBeVisible();
    await expect(page.getByTestId('user-tenant-3')).toBeVisible();
    await page.getByTestId('user-tenant-2').click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cube-tenant'))).toBe('t2');
    await expect.poll(() => authInfoRequestHeaders.at(-1)).toBe('t2');
    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-panel')).toContainText('研发租户');

    await page.getByTestId('user-tenant-0').click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cube-tenant'))).toBe(null);
    await expect.poll(() => authInfoRequestHeaders.at(-1)).toBe(null);
    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-panel')).toContainText('管理后台');

    expect(switchCalls.map((item) => item.query)).toEqual(['2', '0']);
    expect(switchCalls.map((item) => item.xTenant)).toEqual(['t1', 't2']);
    expect(switchCalls.every((item) => !item.body)).toBe(true);
  });

  test('顶栏不向非系统管理员显示返回管理后台入口', async ({ page }) => {
    systemAdmin = false;
    await page.goto('/account/tenants');
    await expect(page.getByTestId('tenants-table')).toBeVisible();

    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('user-tenant-2')).toBeVisible();
    await expect(page.getByTestId('user-tenant-0')).toHaveCount(0);
    await expect(page.getByTestId('user-tenant-3')).toHaveCount(0);
  });

  test('实际导航后多标签使用本地化标题，并随语言切换更新', async ({ page }) => {
    await page.goto('/account/profile');
    await expect(page.getByTestId('profile-tenants')).toBeVisible();

    await page.getByRole('link', { name: '查看全部' }).click();
    await expect(page).toHaveURL(/\/account\/tenants$/);

    const strip = page.getByTestId('tab-strip');
    await expect(strip).toBeVisible();
    await expect(strip.getByRole('button', { name: '我的租户', exact: true })).toBeVisible();
    await expect(strip.getByRole('button', { name: '/account/tenants', exact: true })).toHaveCount(0);

    await page.getByTestId('language-switch').selectOption('en-US');
    await expect(strip.getByRole('button', { name: 'My tenants', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My tenants' })).toBeVisible();
  });
});