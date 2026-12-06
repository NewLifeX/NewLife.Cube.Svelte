import { expect, test } from '@playwright/test';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:5186').replace(/\/+$/, '');

const menus = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    parentId: 0,
    url: '/Admin',
    visible: true,
    children: [
      { id: 2, name: 'User', displayName: '用户管理', parentId: 1, url: '/Admin/User', visible: true, children: [] },
      {
        id: 3,
        name: 'TenantUser',
        displayName: '租户关系',
        parentId: 1,
        url: '/Admin/TenantUser',
        visible: false,
        searchable: false,
        children: [],
      },
      { id: 4, name: 'Hidden', displayName: '隐藏页面', parentId: 1, url: '/Admin/Hidden', visible: false, children: [] },
      {
        id: 5,
        name: 'TenantGroup',
        displayName: '租户分组',
        parentId: 1,
        url: '/Admin/TenantGroup',
        visible: true,
        searchable: false,
        children: [
          {
            id: 6,
            name: 'TenantChild',
            displayName: '租户子页',
            parentId: 5,
            url: '/Admin/TenantGroup/Child',
            visible: true,
            children: [],
          },
        ],
      },
    ],
  },
  {
    id: 7,
    name: 'TenantRoot',
    displayName: '租户入口',
    parentId: 0,
    url: '/Admin/TenantRoot',
    visible: true,
    searchable: false,
    children: [],
  },
  {
    id: 8,
    name: 'HiddenRoot',
    displayName: '隐藏根',
    parentId: 0,
    url: '/Admin/HiddenRoot',
    visible: false,
    children: [],
  },
];

test.use({ baseURL: BASE_URL });

test.describe('菜单搜索 searchable 门禁（隔离 mock）', () => {
  test.beforeEach(async ({ context, page }) => {
    await context.addCookies([{ name: 'token', value: 'mock-token', url: BASE_URL }]);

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
              language: { current: 'zh-CN', default: 'zh-CN', options: [{ code: 'zh-CN', name: '简体中文' }] },
              features: {},
            },
          },
        });
      }
      if (path === '/auth/info') {
        return route.fulfill({
          json: { code: 0, data: { id: 1, name: 'admin', displayName: '管理员', isSystemAdmin: true } },
        });
      }
      if (path === '/cube/menutree') return route.fulfill({ json: { code: 0, data: menus } });
      if (path === '/notify/count') return route.fulfill({ json: { code: 0, data: { count: 0 } } });
      if (path === '/notify/recent' || path === '/notify/incremental') {
        return route.fulfill({ json: { code: 0, data: [] } });
      }
      if (path === '/notify/streamticket') return route.fulfill({ json: { code: 0, data: { ticket: 'mock', expiresIn: 60 } } });
      if (path === '/notify/stream') {
        return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      }
      if (path === '/api/admin/index/dashboard') {
        return route.fulfill({
          json: { code: 0, data: { user: { name: 'admin', displayName: '管理员' }, kpis: [], widgets: [], quickLinks: [] } },
        });
      }
      if (path === '/api/admin/index/getwidgetlayout') return route.fulfill({ json: { code: 0, data: {} } });
      if (path === '/api/admin/index/monitordata') return route.fulfill({ json: { code: 0, data: { xs: [], series: [] } } });
      if (path.startsWith('/api/') || path.startsWith('/cube/') || path.startsWith('/auth/')) {
        return route.fulfill({ json: { code: 0, data: null } });
      }
      return route.continue();
    });
  });

  test('searchable=false 不出现在搜索、默认预览与 ~ 根级搜索，未标记隐藏菜单仍可搜到', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('menu-search-trigger')).toBeVisible();
    await page.getByTestId('menu-search-trigger').click();

    const input = page.getByTestId('menu-search-input');
    const results = page.getByTestId('menu-search-results');
    const item = (url: string) => results.locator(`button[data-menu-url="${url}"]`);

    await input.fill('租户');
    await expect(item('/Admin/TenantUser')).toHaveCount(0);
    await expect(item('/Admin/TenantGroup')).toHaveCount(0);
    await expect(item('/Admin/TenantRoot')).toHaveCount(0);
    // 显式排除项的未标记子菜单沿用原行为，仍参与搜索
    await expect(item('/Admin/TenantGroup/Child')).toBeVisible();

    await input.fill('隐藏');
    await expect(item('/Admin/Hidden')).toBeVisible();
    await expect(item('/Admin/HiddenRoot')).toBeVisible();
    await expect(item('/Admin/TenantUser')).toHaveCount(0);

    await input.fill('');
    await expect(item('/Admin/Hidden')).toBeVisible();
    await expect(item('/Admin/TenantUser')).toHaveCount(0);
    await expect(item('/Admin/TenantGroup')).toHaveCount(0);
    await expect(item('/Admin/TenantRoot')).toHaveCount(0);

    await input.fill('~租户');
    await expect(item('/Admin/TenantRoot')).toHaveCount(0);
    await input.fill('~隐藏');
    await expect(item('/Admin/HiddenRoot')).toBeVisible();
  });
});