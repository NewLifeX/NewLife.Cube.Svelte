/**
 * 列表 ItemType 覆盖（《皮肤功能清单》§6.3）
 */
import { expect, test, type Page } from '@playwright/test';
import { login, pageDelete, searchKeyword, tableRows, uniqueName } from './helpers';

const USER = '/api/Admin/User';

async function gotoSearch(page: Page, path: string, keyword: string) {
  await page.goto(path);
  await expect(page.getByTestId('data-table')).toBeVisible();
  await searchKeyword(page, keyword);
}

test.describe('列表 ItemType', () => {
  test('文本/布尔/枚举/关联/日期时间按类型渲染', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-types');
    const created = await page.request.post(USER, {
      data: { Name: name, Password: 'admin123', DisplayName: `${name}-显示`, Sex: 2, Enable: true, RoleId: 3 },
    });
    const user = (await created.json()).data;
    try {
      await gotoSearch(page, '/Admin/User', name);
      const row = tableRows(page).filter({ hasText: `${name}-显示` });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('女');
      await expect(row).toContainText('普通用户');
      await expect(row.locator('.cell-success').first()).toBeVisible();

      // 最小日期 0001-01-01 由皮肤主动隐藏；日期格式化用有登录记录的 admin 校验
      await searchKeyword(page, 'admin');
      await expect(tableRows(page).filter({ hasText: '管理员' }).first()).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
    } finally {
      await pageDelete(page, `${USER}/${user.id}`);
    }
  });

  test('数值右对齐、千分位与容量单位', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-num');
    const created = await page.request.post('/api/Cube/Attachment', {
      data: { FileName: `${name}.bin`, Title: name, Size: 1234567, Downloads: 1234567 },
    });
    const file = (await created.json()).data;
    try {
      await gotoSearch(page, '/Cube/Attachment', name);
      const row = tableRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('1,234,567');

      const downloads = row.getByText('1,234,567', { exact: true });
      expect(await downloads.evaluate((el) => getComputedStyle(el.closest('td')!).textAlign)).toBe('right');
      // 容量按 GMK 显示为 1.18M 之类
      await expect(row).toContainText(/\d+(\.\d+)?M/);
    } finally {
      await pageDelete(page, `/api/Cube/Attachment/${file.id}`);
    }
  });

  test('时长字段格式化', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-span');
    const created = await page.request.post('/api/Admin/AccessRule', {
      data: { Name: name, Priority: 0, ActionKind: 1, BlockCode: 0, LimitDimension: 1, LimitCycle: 3661, LimitTimes: 5 },
    });
    const rule = (await created.json()).data;
    try {
      await gotoSearch(page, '/Admin/AccessRule', name);
      const row = tableRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('01:01:01');
    } finally {
      await pageDelete(page, `/api/Admin/AccessRule/${rule.id}`);
    }
  });

  test('图片列渲染缩略图', async ({ page }) => {
    await login(page);
    await gotoSearch(page, '/Admin/User', 'admin');
    const row = tableRows(page).filter({ hasText: '管理员' }).first();
    await expect(row).toHaveCount(1);
    const img = row.locator('img').first();
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('src', /Avatar/);
  });

  test('Markdown 富文本列渲染内容', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-md');
    const created = await page.request.post('/api/Admin/Role', {
      data: { Name: name, Type: 1, DataScope: 0, Sort: 9, Ex1: 0, Ex2: 0, Ex3: 0, Remark: '**加粗内容**' },
    });
    const role = (await created.json()).data;
    try {
      await gotoSearch(page, '/Admin/Role', name);
      const row = tableRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row.locator('.rich-cell strong')).toContainText('加粗内容');
    } finally {
      await pageDelete(page, `/api/Admin/Role/${role.id}`);
    }
  });

  test('虚拟列生成可点击地址', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-link');
    const created = await page.request.post('/api/Cube/CronJob', {
      data: { Name: name, Cron: '0 0 3 * * ?', Enable: false },
    });
    const job = (await created.json()).data;
    try {
      await gotoSearch(page, '/Cube/CronJob', name);
      const row = tableRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      const execute = row.getByRole('link', { name: '马上执行' });
      await expect(execute).toBeVisible();
      await expect(execute).toHaveAttribute('href', new RegExp(`/Cube/CronJob/ExecuteNow\\?id=${job.id}`));
    } finally {
      await pageDelete(page, `/api/Cube/CronJob/${job.id}`);
    }
  });

  test('列宽与横向滚动', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
    const headers = page.locator('[data-testid="data-table"] thead th');
    expect(await headers.filter({ hasText: '编号' }).first().evaluate((el) => (el as HTMLElement).style.width)).toBe('80px');
    expect(await headers.filter({ hasText: '登录次数' }).first().evaluate((el) => (el as HTMLElement).style.width)).toBe('100px');
    expect(await headers.filter({ hasText: '最后登录' }).first().evaluate((el) => (el as HTMLElement).style.width)).toBe('140px');

    await page.setViewportSize({ width: 720, height: 900 });
    const overflow = await page
      .getByTestId('data-table')
      .evaluate((el) => ({ scrollWidth: el.parentElement!.scrollWidth, clientWidth: el.parentElement!.clientWidth }));
    expect(overflow.scrollWidth).toBeGreaterThan(overflow.clientWidth);
  });
});
