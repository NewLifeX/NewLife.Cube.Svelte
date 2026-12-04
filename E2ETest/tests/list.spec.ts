import { expect, test } from '@playwright/test';
import { expectToast, login } from './helpers';
import { buildZip } from './zip';

test.describe('实体列表增强', () => {
  test('列表加载、分页与统计信息', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByText(/合计 \d+ 条/).first()).toBeVisible();
    await expect(page.locator('select').filter({ hasText: '条/页' })).toHaveCount(1);
  });

  test('列设置可隐藏列并按页面持久化', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const table = page.getByTestId('data-table');
    await expect(table.getByRole('columnheader', { name: '昵称' })).toBeVisible();
    await page.getByTestId('column-setting-trigger').click();
    await page.getByRole('checkbox', { name: '昵称' }).click();
    await expect(table.getByRole('columnheader', { name: '昵称' })).toHaveCount(0);

    const prefs = await page.evaluate(() => localStorage.getItem('cube-svelte.columns./Admin/User'));
    expect(prefs).toContain('DisplayName');

    await page.reload();
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByTestId('data-table').getByRole('columnheader', { name: '昵称' })).toHaveCount(0);

    // 恢复默认
    await page.getByTestId('column-setting-trigger').click();
    await page.getByRole('button', { name: '恢复默认' }).click();
    await expect(page.getByTestId('data-table').getByRole('columnheader', { name: '昵称' })).toBeVisible();
  });

  test('导出格式包含 Excel/CSV/JSON/XML/Zip', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
    const select = page.getByTestId('export-select');
    await expect(select).toBeVisible();
    const labels = await select.locator('option').allTextContents();
    expect(labels).toEqual(['导出…', '导出 Excel', '导出 CSV', '导出 JSON', '导出 XML', '导出 Zip']);
  });

  test('导出 Zip 触发 zip 下载', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
    const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
    await page.getByTestId('export-select').selectOption({ label: '导出 Zip' });
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.zip$/i);
  });

  test('导入 Zip（内含 Csv）新增用户并落库', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
    const name = `e2e-zip-${Date.now()}`;
    // 显式主键，避免 Merge 命中已有行
    const id = 9_400_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password\n${id},${name},Zip导入,admin123\n`;

    await page.getByTestId('import-input').setInputFiles({
      name: 'users.zip',
      mimeType: 'application/zip',
      buffer: buildZip([{ name: 'users.csv', content: csv }]),
    });

    // C-07：Zip 自动解包导入，结果弹窗给出汇总
    await expect(page.getByText('导入结果')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/成功/).first()).toBeVisible();

    // 落库校验：按关键字查接口确认新行存在
    const res = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(name)}`);
    expect(res.ok()).toBeTruthy();
    expect(JSON.stringify(await res.json())).toContain('Zip导入');
  });

  test('管理员可看到开发操作入口', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await page.getByTestId('develop-menu').click();
    await expect(page.getByRole('button', { name: '备份数据' })).toBeVisible();
    await expect(page.getByRole('button', { name: '清空数据表' })).toBeVisible();
  });

  test('表格与图表视图切换', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await page.getByTestId('view-toggle').click();
    await expect(page.getByTestId('data-table')).toHaveCount(0);
    // 有图表配置时渲染图表，缺少配置时给出空状态
    await expect(page.getByTestId('chart-item').first().or(page.getByText('暂无数据').first())).toBeVisible();

    await page.getByTestId('view-toggle').click();
    await expect(page.getByTestId('data-table')).toBeVisible();
  });

  test('表头排序切换升降序', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    const header = page.getByTestId('data-table').getByRole('columnheader', { name: /名称/ });
    await expect(header).toHaveAttribute('aria-sort', 'none');

    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'ascending');
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'descending');
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'none');
  });

  test('配置页按元数据渲染字段并可保存', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/XCode');
    await expect(page.getByRole('heading', { name: 'XCode设置' })).toBeVisible();
    await expect(page.getByText('慢SQL阈值（毫秒）').first()).toBeVisible();
    const save = page.getByTestId('config-save');
    await expect(save).toBeVisible();

    // 字段控件：标签是字段容器内的 label，控件紧随其后（皮肤未给控件设置 id）
    const threshold = () =>
      page
        .locator('label')
        .filter({ hasText: /^慢SQL阈值（毫秒）/ })
        .first()
        .locator('..')
        .locator('input')
        .first();

    // 读 → 改 → 存：切换慢 SQL 阈值，保存后重读确认落库，再还原原值
    const original = await threshold().inputValue();
    const next = original === '1200' ? '1000' : '1200';
    await threshold().fill(next);
    await save.click();
    await expectToast(page, '保存成功');

    await page.reload();
    await expect(page.getByRole('heading', { name: 'XCode设置' })).toBeVisible();
    await expect(threshold()).toHaveValue(next);

    // 还原，避免污染站点配置
    await threshold().fill(original);
    await page.getByTestId('config-save').click();
    await expectToast(page, '保存成功');
  });

  test('元数据不可用的路径给出友好降级', async ({ page }) => {
    await login(page);
    await page.goto('/NotExists/Page');
    await expect(page.getByText('页面暂不支持')).toBeVisible();
  });
});
