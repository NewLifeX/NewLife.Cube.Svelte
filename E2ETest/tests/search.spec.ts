/**
 * 搜索区控件覆盖（《皮肤功能清单》§6.3）
 *
 * 验证关键字、布尔、枚举、数据源多选、日期区间、地区级联与数值输入。
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  apiCreateUser,
  apiDeleteParameter,
  apiFind,
  login,
  pageDelete,
  searchField,
  showAdvancedSearch,
  tableRows,
  uniqueName,
} from './helpers';

const USER = '/api/Admin/User';

async function submitSearch(page: Page) {
  await page.getByTestId('search-submit').click();
}

async function gotoUser(page: Page) {
  await page.goto('/Admin/User');
  await expect(page.getByTestId('data-table')).toBeVisible();
}

/** 从下拉里按文字片段取真实 option 标签，避免省市全称差异 */
async function pickOptionByText(select: Locator, text: string) {
  const options = await select.locator('option').allTextContents();
  const label = options.find((item) => item.includes(text) && !item.startsWith('请选择'));
  expect(label, `下拉里找不到「${text}」：${options.join('|')}`).toBeTruthy();
  await select.selectOption({ label: label! });
}

test.describe('搜索区控件', () => {
  test('模糊关键字与重置', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-kw');
    const other = uniqueName('e2e6-kw-other');
    const hit = await apiCreateUser(page, prefix);
    const miss = await apiCreateUser(page, other);
    try {
      await gotoUser(page);
      await page.getByTestId('search-keyword').fill(prefix);
      await submitSearch(page);
      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: other })).toHaveCount(0);

      await page.getByTestId('search-reset').click();
      await expect(page.getByTestId('search-keyword')).toHaveValue('');
      await expect(tableRows(page).filter({ hasText: other })).toHaveCount(1);
    } finally {
      await pageDelete(page, `${USER}/${hit.id}`);
      await pageDelete(page, `${USER}/${miss.id}`);
    }
  });

  test('布尔单选按启用状态过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-bool');
    const enabled = await apiCreateUser(page, `${prefix}-on`, { Enable: true });
    const disabled = await apiCreateUser(page, `${prefix}-off`, { Enable: false });
    try {
      await gotoUser(page);
      await showAdvancedSearch(page);
      const select = page.getByTestId('search-Enable');
      await select.selectOption('false');
      await submitSearch(page);
      await expect(tableRows(page).filter({ hasText: `${prefix}-off` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-on` })).toHaveCount(0);

      await select.selectOption('true');
      await submitSearch(page);
      await expect(tableRows(page).filter({ hasText: `${prefix}-on` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-off` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${enabled.id}`);
      await pageDelete(page, `${USER}/${disabled.id}`);
    }
  });

  test('枚举单选按性别过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-sex');
    const male = await apiCreateUser(page, `${prefix}-m`, { Sex: 1 });
    const female = await apiCreateUser(page, `${prefix}-f`, { Sex: 2 });
    try {
      await gotoUser(page);
      await page.getByTestId('search-Sex').selectOption({ label: '男' });
      await submitSearch(page);
      const row = tableRows(page).filter({ hasText: `${prefix}-m` });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('男');
      await expect(tableRows(page).filter({ hasText: `${prefix}-f` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${male.id}`);
      await pageDelete(page, `${USER}/${female.id}`);
    }
  });

  test('数据源多选按角色过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-role');
    const normal = await apiCreateUser(page, `${prefix}-n`, { RoleId: 3 });
    const guest = await apiCreateUser(page, `${prefix}-g`, { RoleId: 4 });
    try {
      await gotoUser(page);
      await page.getByTestId('search-RoleId').click();
      const pop = page.locator('.multi-pop');
      await expect(pop).toBeVisible();
      await pop.locator('label.multi-option').filter({ hasText: '普通用户' }).locator('input').check();
      // 点击遮罩关闭多选浮层（触发按钮被遮罩覆盖，点击等价于关闭）
      await page.getByTestId('search-RoleId').click({ force: true, position: { x: 10, y: 10 } });
      await expect(pop).toHaveCount(0);
      await expect(page.getByTestId('search-RoleId')).toContainText('普通用户');

      await submitSearch(page);
      await expect(tableRows(page).filter({ hasText: `${prefix}-n` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-g` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${normal.id}`);
      await pageDelete(page, `${USER}/${guest.id}`);
    }
  });

  test('日期区间按起止两端过滤', async ({ page }) => {
    await login(page);
    const stats = await apiFind(page, '/api/Admin/UserStat', { pageSize: 5 });
    const day = String(stats.data?.[0]?.date ?? '').slice(0, 10);
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await page.goto('/Admin/UserStat');
    await expect(page.getByTestId('data-table')).toBeVisible();
    const start = page.getByTestId('search-dtStart');
    const end = page.getByTestId('search-dtEnd');
    await start.fill(`${day}T00:00`);
    await end.fill(`${day}T23:59`);
    const request = page.waitForRequest((req) => req.url().includes('/api/Admin/UserStat?'));
    await submitSearch(page);
    const url = new URL((await request).url());
    expect(url.searchParams.get('dtStart')).toContain(day);
    expect(url.searchParams.get('dtEnd')).toContain(day);
    await expect(tableRows(page).first()).toBeVisible();

    // 2099 年区间必然无数据，验证起止两端都参与过滤
    await start.fill('2099-05-05T00:00');
    await end.fill('2099-05-15T23:59');
    await submitSearch(page);
    await expect(page.getByText('还没有数据')).toBeVisible();
    await expect(tableRows(page)).toHaveCount(0);
  });

  test('地区级联按省市区过滤', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-area');
    const beijing = await apiCreateUser(page, `${prefix}-bj`, { AreaId: 110101 });
    const shanghai = await apiCreateUser(page, `${prefix}-sh`, { AreaId: 310101 });
    try {
      await gotoUser(page);
      await showAdvancedSearch(page);
      const selects = searchField(page, '地区').locator('select');
      await expect(selects).toHaveCount(3);
      await pickOptionByText(selects.nth(0), '北京');
      await pickOptionByText(selects.nth(1), '市辖区');
      await pickOptionByText(selects.nth(2), '东城');
      // 关键字限定到本次创建的两条，避免库里其它同地区用户让计数断言变成不确定
      await searchField(page, '关键字').locator('input').fill(prefix);
      await submitSearch(page);
      await expect(tableRows(page).filter({ hasText: `${prefix}-bj` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-sh` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${beijing.id}`);
      await pageDelete(page, `${USER}/${shanghai.id}`);
    }
  });

  test('数值输入按用户过滤（宿主无数值区间搜索项）', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-num');
    const own = await page.request
      .post('/api/Admin/Parameter', { data: { Name: `${prefix}-own`, Kind: 0, UserId: 1, Ex1: 0, Ex2: 0, Ex3: 0 } })
      .then((res) => res.json());
    const other = await page.request
      .post('/api/Admin/Parameter', { data: { Name: `${prefix}-other`, Kind: 0, UserId: 99999, Ex1: 0, Ex2: 0, Ex3: 0 } })
      .then((res) => res.json());
    expect(own.code).toBe(0);
    expect(other.code).toBe(0);
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.getByTestId('data-table')).toBeVisible();
      const input = page.getByTestId('search-UserId');
      await input.fill('1');
      await input.press('Enter');
      await expect(tableRows(page).filter({ hasText: `${prefix}-own` })).toHaveCount(1);
      await expect(tableRows(page).filter({ hasText: `${prefix}-other` })).toHaveCount(0);
    } finally {
      await apiDeleteParameter(page, own.data.id);
      await apiDeleteParameter(page, other.data.id);
    }
  });
});
