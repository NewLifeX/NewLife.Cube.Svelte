/**
 * 租户列表成员入口的筛选上下文（真实组件 + 隔离网络 mock）。
 *
 * 不启动真实后端：所有 /Auth、/Cube、/Notify 与 /api 请求都由 page.route 接管。
 * 验证 /Admin/TenantUser?tenantId=1 的列表、搜索、重置、分页、排序、导出与详情始终携带
 * 当前 tenantId，并验证换租户后旧请求、旧详情、旧删除确认不会影响新租户。
 *
 * 运行：E2E_NO_WEBSERVER=1 E2E_BASE_URL=http://127.0.0.1:5199 pnpm exec playwright test tests/tenant-user-scope.spec.ts
 */
import { expect, test, type Page } from '@playwright/test';

const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:5199').replace(/\/+$/, '');

interface Row {
  Id: number;
  TenantName: string;
  UserName: string;
  RoleNames: string;
  Enable: boolean;
}

interface ListCall {
  url: URL;
  tenantId: number;
  q: string;
  pageIndex: number;
  sort: string;
  desc: boolean;
}

interface DetailCall {
  url: URL;
  id: string;
  tenantId: number;
}

let listCalls: ListCall[] = [];
let detailCalls: DetailCall[] = [];
let deleteCalls: Array<{ method: string; url: URL }> = [];
let exportCalls: URL[] = [];
let onlineExportCalls: URL[] = [];
let onlineDeleteCalls: URL[] = [];
let downloads: string[] = [];
let listHold: { match: (call: ListCall) => boolean; promise: Promise<void>; release: () => void; used: boolean } | null = null;
let detailDelay: (call: DetailCall) => number = () => 0;
let exportHold: { promise: Promise<void>; release: () => void; settled: Promise<void>; settle: () => void } | null = null;
let batchDeleteHold: { promise: Promise<void>; release: () => void } | null = null;

/** 显式挂起第一条匹配的列表请求，测试在第二页响应和渲染后再放行 */
function holdList(match: (call: ListCall) => boolean) {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  listHold = { match, promise, release, used: false };
  return release;
}

/** 显式挂起导出响应，测试在切换租户后再放行并等待旧导出处理结束 */
function holdExport() {
  let release!: () => void;
  let settle!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  const settled = new Promise<void>((resolve) => {
    settle = resolve;
  });
  exportHold = { promise, release, settled, settle };
  return exportHold;
}

/** 显式挂起批量删除响应，测试在 B 页面表单/选中建立后再放行 */
function holdBatchDelete() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  batchDeleteHold = { promise, release };
  return release;
}

const rowsByTenant: Record<number, Row[]> = {
  1: [
    { Id: 101, TenantName: 'Tenant A', UserName: 'A-User', RoleNames: 'Admin', Enable: true },
    { Id: 102, TenantName: 'Tenant A', UserName: 'A-User-2', RoleNames: 'Member', Enable: true },
  ],
  2: [
    { Id: 201, TenantName: 'Tenant B', UserName: 'B-User', RoleNames: 'Admin', Enable: true },
    { Id: 202, TenantName: 'Tenant B', UserName: 'B-User-2', RoleNames: 'Member', Enable: true },
  ],
};

const metaPayload = {
  setting: {
    enableAdd: false,
    enableNavbar: true,
    enableSelect: true,
    enableToolbar: true,
    enableFooter: false,
    enableTableDoubleClick: false,
  },
  entity: { name: 'TenantUser', displayName: '租户关系', primaryKey: 'Id' },
  list: [
    { name: 'Id', displayName: '编号', typeName: 'Int32', primaryKey: true },
    { name: 'TenantName', displayName: 'Tenant', typeName: 'String' },
    { name: 'UserName', displayName: 'User', typeName: 'String' },
    { name: 'RoleNames', displayName: 'Role', typeName: 'String' },
    { name: 'Enable', displayName: 'Enable', typeName: 'Boolean' },
  ],
  search: [
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32' },
    { name: 'Q', kind: 'keyword', displayName: '关键字' },
    { name: 'Enable', typeName: 'Boolean', displayName: '启用' },
  ],
  form: [
    { name: 'UserName', displayName: 'User', typeName: 'String' },
    { name: 'RoleNames', displayName: 'Role', typeName: 'String' },
  ],
  add: [],
  edit: [
    { name: 'UserName', displayName: 'User', typeName: 'String' },
    { name: 'RoleNames', displayName: 'Role', typeName: 'String' },
  ],
  detail: [
    { name: 'Id', displayName: '编号', typeName: 'Int32', primaryKey: true },
    { name: 'TenantName', displayName: 'Tenant', typeName: 'String' },
    { name: 'UserName', displayName: 'User', typeName: 'String' },
  ],
  toolbar: [],
};

const onlineMetaPayload = {
  setting: {
    enableAdd: false,
    enableNavbar: true,
    enableSelect: true,
    enableToolbar: true,
    enableFooter: false,
    enableTableDoubleClick: false,
  },
  entity: { name: 'UserOnline', displayName: '在线用户', primaryKey: 'Id' },
  list: [
    { name: 'Id', displayName: '编号', typeName: 'Int32', primaryKey: true },
    { name: 'Name', displayName: '用户名', typeName: 'String' },
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32' },
  ],
  search: [
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32' },
    { name: 'Q', kind: 'keyword', displayName: '关键字' },
  ],
  form: [
    { name: 'Name', displayName: '用户名', typeName: 'String' },
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32' },
  ],
  add: [],
  edit: [],
  detail: [
    { name: 'Id', displayName: '编号', typeName: 'Int32', primaryKey: true },
    { name: 'Name', displayName: '用户名', typeName: 'String' },
    { name: 'TenantId', displayName: '租户编号', typeName: 'Int32' },
  ],
  toolbar: [],
};

const onlineRows = [{ Id: 9001, Name: 'Online-A', TenantId: 9 }];

const menus = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    parentId: 0,
    url: '/Admin',
    visible: true,
    children: [
      {
        id: 2,
        name: 'TenantUser',
        displayName: '租户关系',
        parentId: 1,
        url: '/Admin/TenantUser',
        visible: true,
        children: [],
      },
    ],
  },
];

function rowsFor(call: ListCall): Row[] {
  const rows = rowsByTenant[call.tenantId] ?? [];
  if (call.pageIndex === 2) {
    return [
      {
        Id: call.tenantId * 1000 + 90,
        TenantName: `Tenant ${call.tenantId}`,
        UserName: `T${call.tenantId}-Page2`,
        RoleNames: 'Member',
        Enable: true,
      },
    ];
  }
  if (!call.q) return rows;
  const keyword = call.q.toLowerCase();
  const matched = rows.filter((row) => row.UserName.toLowerCase().includes(keyword));
  // slow 关键字用于制造乱序响应：返回一条可识别的慢结果
  if (!matched.length && keyword === 'slow') {
    return [{ Id: call.tenantId * 1000 + 1, TenantName: `Tenant ${call.tenantId}`, UserName: 'SLOW-RESULT', RoleNames: 'Member', Enable: true }];
  }
  return matched;
}

async function installMocks(page: Page) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== BASE_URL) return route.abort();
    const path = url.pathname.toLowerCase();
    const method = request.method();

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
        json: { code: 0, data: { id: 1, name: 'admin', displayName: '管理员', isSystemAdmin: true, enableTenant: true, tenantId: 1 } },
      });
    }
    if (path === '/cube/menutree') return route.fulfill({ json: { code: 0, data: menus } });
    if (path === '/notify/count') return route.fulfill({ json: { code: 0, data: { count: 0 } } });
    if (path === '/notify/recent' || path === '/notify/incremental') return route.fulfill({ json: { code: 0, data: [] } });
    if (path === '/notify/streamticket') return route.fulfill({ json: { code: 0, data: { ticket: 'mock', expiresIn: 60 } } });
    if (path === '/notify/stream') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });

    if (path === '/api/admin/useronline/meta') {
      return route.fulfill({ json: { code: 0, data: onlineMetaPayload } });
    }
    if (path === '/api/admin/useronline/charts') {
      return route.fulfill({ json: { code: 0, data: [] } });
    }
    if (path === '/api/admin/useronline/export') {
      onlineExportCalls.push(url);
      return route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': 'attachment; filename="online-users.xlsx"',
        },
        body: 'mock-online-export',
      });
    }
    if (path === '/api/admin/useronline' && method === 'GET') {
      return route.fulfill({ json: { code: 0, data: onlineRows, page: { totalCount: 1 } } });
    }
    if (path === '/api/admin/useronline' && method === 'DELETE') {
      onlineDeleteCalls.push(url);
      return route.fulfill({ json: { code: 0, data: true } });
    }
    if (path === '/api/admin/tenantuser/meta') {
      return route.fulfill({ json: { code: 0, data: metaPayload } });
    }
    if (path === '/api/admin/tenantuser/charts') {
      return route.fulfill({ json: { code: 0, data: [] } });
    }
    if (path === '/api/admin/tenantuser/export') {
      exportCalls.push(url);
      const fulfillExport = () =>
        route.fulfill({
          status: 200,
          headers: {
            'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'content-disposition': 'attachment; filename="tenant-users.xlsx"',
          },
          body: 'mock-export',
        });
      if (exportHold) {
        const hold = exportHold;
        exportHold = null;
        await hold.promise;
        try {
          return await fulfillExport();
        } catch {
          // 切换租户后 fetch 会被 abort，route.fulfill 可能因请求已结束而失败
          return;
        } finally {
          hold.settle();
        }
      }
      return fulfillExport();
    }
    if (path === '/api/admin/tenantuser' && method === 'GET') {
      const call: ListCall = {
        url,
        tenantId: Number(url.searchParams.get('tenantId') ?? 0),
        q: url.searchParams.get('q') ?? url.searchParams.get('Q') ?? '',
        pageIndex: Number(url.searchParams.get('pageIndex') ?? 0),
        sort: url.searchParams.get('sort') ?? '',
        desc: url.searchParams.get('desc') === 'true',
      };
      listCalls.push(call);
      if (listHold && !listHold.used && listHold.match(call)) {
        listHold.used = true;
        await listHold.promise;
      }
      return route.fulfill({
        json: {
          code: 0,
          data: rowsFor(call),
          page: { totalCount: 105 },
        },
      });
    }
    if (path === '/api/admin/tenantuser' && method === 'DELETE') {
      deleteCalls.push({ method, url });
      if (batchDeleteHold) {
        const hold = batchDeleteHold;
        batchDeleteHold = null;
        await hold.promise;
      }
      try {
        return await route.fulfill({ json: { code: 0, data: true } });
      } catch {
        // 页面切换后请求可能已结束
        return;
      }
    }

    const detailMatch = /^\/api\/admin\/tenantuser\/([^/]+)$/.exec(path);
    if (detailMatch) {
      const id = decodeURIComponent(detailMatch[1]);
      const tenantId = Number(url.searchParams.get('tenantId') ?? 0);
      if (method === 'GET') {
        const call: DetailCall = { url, id, tenantId };
        detailCalls.push(call);
        const delay = detailDelay(call);
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
        const row = Object.values(rowsByTenant)
          .flat()
          .find((item) => String(item.Id) === id);
        return route.fulfill({ json: { code: 0, data: row ?? {} } });
      }
      if (method === 'DELETE') {
        deleteCalls.push({ method, url });
        return route.fulfill({ json: { code: 0, data: true } });
      }
    }

    if (path.startsWith('/api/') || path.startsWith('/cube/') || path.startsWith('/auth/')) {
      return route.fulfill({ json: { code: 0, data: null } });
    }
    return route.continue();
  });
}

/** 同路由切换 query：走 pushState + popstate，保持同一个 Svelte 组件实例 */
async function switchTenant(page: Page, tenantId: number) {
  await page.evaluate((id) => {
    history.pushState({}, '', `/Admin/TenantUser?tenantId=${id}`);
    window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  }, tenantId);
  await expect(page).toHaveURL(new RegExp(`tenantId=${tenantId}(?:$|&)`));
}

/** 测试侧事件循环屏障：等待两帧，让已返回响应的微任务与渲染落定 */
async function settleApp(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

function lastListCall() {
  return listCalls[listCalls.length - 1];
}

test.use({ baseURL: BASE_URL, acceptDownloads: true });

test.describe('租户成员列表筛选上下文（隔离 mock）', () => {
  test.beforeEach(async ({ context, page }) => {
    listCalls = [];
    detailCalls = [];
    deleteCalls = [];
    exportCalls = [];
    onlineExportCalls = [];
    onlineDeleteCalls = [];
    downloads = [];
    listHold = null;
    detailDelay = () => 0;
    exportHold = null;
    batchDeleteHold = null;
    page.on('download', (download) => downloads.push(download.url()));
    await context.addCookies([{ name: 'token', value: 'mock-token', url: BASE_URL }]);
    await installMocks(page);
  });

  test('初次列表、搜索、重置、分页、排序与导出都保留 tenantId', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByText('A-User', { exact: true })).toBeVisible();
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);
    // UI 页码与请求 pageIndex 都从 1 开始
    expect(lastListCall()?.pageIndex).toBe(1);
    expect(lastListCall()?.url.searchParams.get('pageIndex')).toBe('1');
    await expect(page.getByTestId('page-1')).toHaveClass(/btn-primary/);
    // 仅有路由 tenantId 不算业务筛选，删除全部必须保持禁用
    await expect(page.getByTestId('delete-all')).toBeDisabled();

    // 搜索
    await page.getByTestId('search-keyword').fill('A-User');
    await page.getByTestId('search-submit').click();
    await expect.poll(() => lastListCall()?.q).toBe('A-User');
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);

    // 重置后仍保留 tenantId
    await page.getByTestId('search-reset').click();
    await expect.poll(() => lastListCall()?.q).toBe('');
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);
    await expect(page.getByTestId('delete-all')).toBeDisabled();

    // 分页保留 tenantId 和排序
    await page.getByTestId('sort-UserName').click();
    await expect.poll(() => lastListCall()?.sort).toBe('UserName');
    await page.getByTestId('page-2').click();
    await expect.poll(() => lastListCall()?.pageIndex).toBe(2);
    expect(lastListCall()?.url.searchParams.get('pageIndex')).toBe('2');
    await expect.poll(() => lastListCall()?.sort).toBe('UserName');
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);
    await expect(page.getByText('T1-Page2', { exact: true })).toBeVisible();

    // 排序取消后分页仍可继续，tenantId 不丢
    await page.getByTestId('page-1').click();
    await page.getByTestId('sort-UserName').click(); // 第二次：降序
    await expect.poll(() => lastListCall()?.desc).toBe(true);
    await page.getByTestId('sort-UserName').click(); // 第三次：取消排序
    await expect.poll(() => lastListCall()?.sort).toBe('');
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);
    await page.getByTestId('page-2').click();
    await expect.poll(() => lastListCall()?.pageIndex).toBe(2);
    expect(lastListCall()?.url.searchParams.get('pageIndex')).toBe('2');
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);

    // 导出 URL 携带 tenantId
    await page.getByTestId('page-1').click();
    const exportRequest = page.waitForRequest((req) => /\/api\/Admin\/TenantUser\/export/i.test(req.url()));
    await page.getByTestId('export-select').selectOption('Excel');
    const exportReq = await exportRequest;
    expect(new URL(exportReq.url()).pathname).toBe('/api/Admin/TenantUser/export');
    expect(exportCalls.length).toBe(1);
    expect(exportCalls[0].pathname).toBe('/api/Admin/TenantUser/export');
    expect(exportCalls[0].searchParams.get('tenantId')).toBe('1');
  });

  test('详情请求携带 tenantId', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await page.getByTestId('row-detail-101').click();
    await expect(page.getByTestId('detail-modal')).toBeVisible();
    await expect.poll(() => detailCalls.length).toBe(1);
    expect(detailCalls[0].id).toBe('101');
    expect(detailCalls[0].tenantId).toBe(1);
  });

  test('换租户关闭旧删除确认，旧确认不会发出 DELETE', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await page.getByTestId('row-delete-101').click();
    await expect(page.getByTestId('delete-confirm')).toBeVisible();

    await switchTenant(page, 2);
    await expect(page.getByText('B-User', { exact: true })).toBeVisible();
    await expect(page.getByTestId('delete-confirm')).toHaveCount(0);
    await settleApp(page);
    expect(deleteCalls).toEqual([]);

    // 回到 A：第一次 A 的确认也不能复活
    await switchTenant(page, 1);
    await expect(page.getByText('A-User', { exact: true })).toBeVisible();
    await expect(page.getByTestId('delete-confirm')).toHaveCount(0);
    expect(deleteCalls).toEqual([]);

    // 新确认可以正常删除，并携带当前 tenantId
    await page.getByTestId('row-delete-101').click();
    await expect(page.getByTestId('delete-confirm')).toBeVisible();
    const deleteRequest = page.waitForRequest((req) => req.method() === 'DELETE' && req.url().includes('/101'));
    await page.getByTestId('delete-confirm-ok').click();
    const request = await deleteRequest;
    expect(new URL(request.url()).searchParams.get('tenantId')).toBe('1');
    await expect.poll(() => deleteCalls.length).toBe(1);
  });

  test('延迟详情返回时租户已切换，旧详情不写入新租户', async ({ page }) => {
    detailDelay = () => 700;
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const oldDetailResponse = page.waitForResponse((resp) => /\/api\/Admin\/TenantUser\/101(?:\?|$)/.test(resp.url()));
    await page.getByTestId('row-detail-101').click();
    await expect(page.getByTestId('detail-modal')).toBeVisible();
    await switchTenant(page, 2);
    await expect(page.getByText('B-User', { exact: true })).toBeVisible();
    await expect(page.getByTestId('detail-modal')).toHaveCount(0);

    await oldDetailResponse;
    await expect(page.getByTestId('detail-modal')).toHaveCount(0);
    await expect(page.getByText('B-User', { exact: true })).toBeVisible();
    expect(detailCalls[0].tenantId).toBe(1);
  });

  test('筛选与分页乱序返回时只保留最后一次列表结果', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByTestId('page-1')).toHaveClass(/btn-primary/);
    expect(lastListCall()?.pageIndex).toBe(1);
    expect(lastListCall()?.url.searchParams.get('pageIndex')).toBe('1');

    // 只挂起第一页的慢搜索，第二页请求不挂起
    const releaseFirst = holdList((call) => call.q === 'slow' && call.pageIndex === 1);
    const slowRequest = page.waitForRequest((req) => /[?&]q=slow/i.test(req.url()) && /[?&]pageIndex=1(?:&|$)/i.test(req.url()));
    const slowResponse = page.waitForResponse((resp) => /[?&]q=slow/i.test(resp.url()) && /[?&]pageIndex=1(?:&|$)/i.test(resp.url()));
    await page.getByTestId('search-keyword').fill('slow');
    await page.getByTestId('search-submit').click();
    await slowRequest;

    // 第二页不受第一条慢请求影响，先返回并完成渲染
    const page2Response = page.waitForResponse((resp) => /[?&]pageIndex=2(?:&|$)/i.test(resp.url()));
    await page.getByTestId('page-2').click();
    await page2Response;
    await expect(page.getByText('T1-Page2', { exact: true })).toBeVisible();
    await expect.poll(() => lastListCall()?.url.searchParams.get('pageIndex')).toBe('2');

    // 第二页已渲染后才放行第一条慢请求
    releaseFirst();
    await slowResponse;
    // 等应用处理完旧响应（测试侧事件循环屏障）
    await settleApp(page);

    // 旧的慢搜索结果不得覆盖第二页
    await expect(page.getByText('T1-Page2', { exact: true })).toBeVisible();
    await expect(page.getByText('SLOW-RESULT', { exact: true })).toHaveCount(0);
    expect(listCalls.every((call) => call.tenantId === 1)).toBe(true);
  });

  test('批量删除确认快照选中项，换租户后不再发送 DELETE', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const checkboxes = page.locator('[data-testid="data-table"] tbody tr[data-row-key] input[type="checkbox"]');
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
    await page.getByTestId('batch-delete').click();
    await expect(page.getByTestId('batch-delete-confirm')).toContainText('2');

    await switchTenant(page, 2);
    await expect(page.getByText('B-User', { exact: true })).toBeVisible();
    await expect(page.getByTestId('batch-delete-confirm')).toHaveCount(0);
    await settleApp(page);
    expect(deleteCalls).toEqual([]);
  });

  test('无业务筛选时删除全部禁用，不会发出 DELETE', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const button = page.getByTestId('delete-all');
    await expect(button).toBeDisabled();
    // 即使通过 DOM 触发被禁用的按钮，也不能打开确认框或发出 DELETE
    await page.evaluate(() => (document.querySelector('[data-testid="delete-all"]') as HTMLButtonElement | null)?.click());
    await settleApp(page);
    await expect(page.getByTestId('delete-all-dialog')).toHaveCount(0);
    expect(deleteCalls).toEqual([]);
  });

  test('冲突 TenantId 被过滤，只发送唯一路由租户值', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1&TenantId=2');
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);

    const call = lastListCall()!;
    expect(call.url.searchParams.getAll('tenantId')).toEqual(['1']);
    expect(call.url.searchParams.get('TenantId')).toBeNull();
    expect(call.url.searchParams.get('tenantID')).toBeNull();
    await expect(page.getByTestId('search-TenantId')).toHaveCount(0);
    await expect(page.getByTestId('delete-all')).toBeDisabled();
  });

  test('A 编辑详情延迟返回时不覆盖已切换的 B 编辑表单', async ({ page }) => {
    detailDelay = (call) => (call.id === '101' ? 700 : 0);
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const oldDetailResponse = page.waitForResponse((resp) => /\/api\/Admin\/TenantUser\/101(?:\?|$)/.test(resp.url()));
    await page.getByTestId('row-edit-101').click();
    const modal = page.getByTestId('form-modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-field="UserName"] input[type="text"]')).toHaveValue('A-User');

    await switchTenant(page, 2);
    await expect(page.getByText('B-User', { exact: true })).toBeVisible();
    await expect(modal).toHaveCount(0);

    await page.getByTestId('row-edit-201').click();
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-field="UserName"] input[type="text"]')).toHaveValue('B-User');

    // A 的延迟详情此时才返回，不能覆盖 B 的表单
    await oldDetailResponse;
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-field="UserName"] input[type="text"]')).toHaveValue('B-User');
    await expect(page.getByText('A-User', { exact: true })).toHaveCount(0);
  });

  test('导出延迟返回时切换租户不会触发旧租户下载', async ({ page }) => {
    const hold = holdExport();
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const exportRequest = page.waitForRequest((req) => /\/api\/Admin\/TenantUser\/export/i.test(req.url()));
    await page.getByTestId('export-select').selectOption('Excel');
    await exportRequest;
    expect(exportCalls.at(-1)?.pathname).toBe('/api/Admin/TenantUser/export');
    expect(exportCalls.at(-1)?.searchParams.get('tenantId')).toBe('1');

    await switchTenant(page, 2);
    await expect(page.getByText('B-User', { exact: true })).toBeVisible();
    hold.release();
    await hold.settled;
    await settleApp(page);
    expect(downloads).toEqual([]);
  });

  test('批量删除实际发出 DELETE，并只带当前租户作用域', async ({ page }) => {
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const checkboxes = page.locator('[data-testid="data-table"] tbody tr[data-row-key] input[type="checkbox"]');
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
    await page.getByTestId('batch-delete').click();
    await expect(page.getByTestId('batch-delete-confirm')).toContainText('2');

    const deleteRequest = page.waitForRequest((req) => req.method() === 'DELETE' && /[?&]ids=/.test(req.url()));
    await page.getByTestId('batch-delete-confirm-ok').click();
    const request = await deleteRequest;
    const url = new URL(request.url());
    expect(url.searchParams.get('tenantId')).toBe('1');
    expect(url.searchParams.get('TenantId')).toBeNull();
    expect(url.searchParams.get('tenantID')).toBeNull();
    expect(url.searchParams.get('ids')?.split(',').sort()).toEqual(['101', '102']);

    await expect.poll(() => deleteCalls.length).toBe(1);
    await expect(page.getByTestId('batch-bar')).toHaveCount(0);
  });

  test('旧批处理响应返回后 B 页面新表单与选中项保持', async ({ page }) => {
    const releaseBatch = holdBatchDelete();
    await page.goto('/Admin/TenantUser?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const checkboxes = page.locator('[data-testid="data-table"] tbody tr[data-row-key] input[type="checkbox"]');
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
    await page.getByTestId('batch-delete').click();
    const batchRequest = page.waitForRequest((req) => req.method() === 'DELETE' && /[?&]ids=/.test(req.url()));
    const batchResponse = page.waitForResponse((resp) => resp.request().method() === 'DELETE' && /[?&]ids=/.test(resp.url()));
    await page.getByTestId('batch-delete-confirm-ok').click();
    await batchRequest;

    await switchTenant(page, 2);
    await expect(page.getByText('B-User', { exact: true })).toBeVisible();
    // B 页面建立新的选中项与编辑表单
    const bCheckboxes = page.locator('[data-testid="data-table"] tbody tr[data-row-key] input[type="checkbox"]');
    await bCheckboxes.nth(0).check();
    await expect(page.getByTestId('batch-bar')).toContainText('1');

    await page.getByTestId('row-edit-201').click();
    const modal = page.getByTestId('form-modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-field="UserName"] input[type="text"]')).toHaveValue('B-User');

    releaseBatch();
    await batchResponse;
    // 等应用处理完旧批处理响应后再断言 B 页面状态
    await settleApp(page);
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-field="UserName"] input[type="text"]')).toHaveValue('B-User');
    await expect(page.getByTestId('batch-bar')).toContainText('1');
    expect(deleteCalls.every((call) => call.url.searchParams.get('tenantId') === '1')).toBe(true);
  });

  test('普通实体保留 TenantId 筛选，不被 URL tenantId 覆盖', async ({ page }) => {
    await page.goto('/Admin/UserOnline?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();
    // 普通实体仍展示自己的 TenantId 搜索字段
    await expect(page.getByTestId('search-TenantId')).toBeVisible();

    await page.getByTestId('search-TenantId').fill('9');
    const searchRequest = page.waitForRequest((req) => {
      if (!/\/api\/Admin\/UserOnline/i.test(req.url())) return false;
      return new URL(req.url()).searchParams.get('TenantId') === '9';
    });
    await page.getByTestId('search-submit').click();
    const searchReq = await searchRequest;
    const listUrl = new URL(searchReq.url());
    expect(listUrl.pathname).toBe('/api/Admin/UserOnline');
    expect(listUrl.searchParams.getAll('TenantId')).toEqual(['9']);
    expect(listUrl.searchParams.getAll('tenantId')).toEqual([]);
    await expect(page.getByTestId('delete-all')).toBeEnabled();

    const exportRequest = page.waitForRequest((req) => /\/api\/Admin\/UserOnline\/export/i.test(req.url()));
    await page.getByTestId('export-select').selectOption('Excel');
    const exportReq = await exportRequest;
    const exportUrl = new URL(exportReq.url());
    expect(exportUrl.searchParams.getAll('TenantId')).toEqual(['9']);
    expect(exportUrl.searchParams.getAll('tenantId')).toEqual([]);

    await page.getByTestId('delete-all').click();
    await expect(page.getByTestId('delete-all-dialog')).toBeVisible();
    await expect(page.getByTestId('delete-all-dialog')).toContainText('1');
    await page.getByTestId('delete-all-confirm').fill('删除');
    const deleteRequest = page.waitForRequest((req) => req.method() === 'DELETE' && /\/api\/Admin\/UserOnline/i.test(req.url()));
    await page.getByTestId('delete-all-ok').click();
    const deleteReq = await deleteRequest;
    const deleteUrl = new URL(deleteReq.url());
    expect(deleteUrl.pathname).toBe('/api/Admin/UserOnline');
    expect(deleteUrl.searchParams.getAll('TenantId')).toEqual(['9']);
    expect(deleteUrl.searchParams.getAll('tenantId')).toEqual([]);
    await expect.poll(() => onlineDeleteCalls.length).toBe(1);
  });

  test('混合大小写成员路由仍启用租户作用域', async ({ page }) => {
    await page.goto('/admin/tEnAnTuSeR?tenantId=1');
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByTestId('search-TenantId')).toHaveCount(0);
    await expect.poll(() => lastListCall()?.tenantId).toBe(1);

    const listUrl = lastListCall()!.url;
    expect(listUrl.pathname.toLowerCase()).toBe('/api/admin/tenantuser');
    expect(listUrl.searchParams.getAll('tenantId')).toEqual(['1']);
    expect(listUrl.searchParams.getAll('TenantId')).toEqual([]);
    await expect(page.getByTestId('delete-all')).toBeDisabled();
  });
});