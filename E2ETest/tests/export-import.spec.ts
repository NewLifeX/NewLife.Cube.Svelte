/**
 * 导出多格式 + 导入（《皮肤功能清单》§6.3 C-05/C-06/C-07）
 */
import { expect, test, type Page } from '@playwright/test';
import { login, pageDelete, uniqueName } from './helpers';

const formats = [
  { label: '导出 Excel', key: 'Excel', ext: /\.xlsx$/i },
  { label: '导出 CSV', key: 'Csv', ext: /\.csv$/i },
  { label: '导出 JSON', key: 'Json', ext: /\.json$/i },
  { label: '导出 XML', key: 'Xml', ext: /\.xml$/i },
  { label: '导出 Zip', key: 'Zip', ext: /\.zip$/i },
];

async function gotoUser(page: Page) {
  await page.goto('/Admin/User');
  await expect(page.getByTestId('data-table')).toBeVisible();
}

test.describe('导出与导入', () => {
  for (const item of formats) {
    test(`${item.label} 真实下载并透传查询条件`, async ({ page }) => {
      await login(page);
      await gotoUser(page);
      await page.getByTestId('search-keyword').fill('admin');
      await page.getByTestId('search-submit').click();
      await expect(page.getByText(/合计 1 条/).first()).toBeVisible();

      const reqPromise = page.waitForRequest((req) => req.url().includes('/export'), { timeout: 20_000 });
      const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
      await page.getByTestId('export-select').selectOption({ label: item.label });
      const [request, download] = await Promise.all([reqPromise, downloadPromise]);

      expect(download.suggestedFilename()).toMatch(item.ext);
      const url = new URL(request.url());
      expect(url.pathname).toMatch(/^(?:\/api)?\/Admin\/User\/export$/);
      expect(url.searchParams.get('format')).toBe(item.key);
      expect(url.searchParams.get('q')).toBe('admin');
      expect(url.host).toBe(new URL(page.url()).host);
    });
  }

  test('导入 Csv 真实落库', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-csv');
    const id = 9_700_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password,Sex\n${id},${name},Csv导入,admin123,1\n`;
    await gotoUser(page);

    await page.getByTestId('import-input').setInputFiles({
      name: 'users.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
    });

    await expect(page.getByText('导入结果')).toBeVisible({ timeout: 20_000 });
    const modal = page.locator('.card').filter({ hasText: '导入结果' }).last();
    await expect(modal).toContainText('总计');
    await expect(modal).toContainText('成功');

    try {
      const rows = await page.request.get('/api/Admin/User', { params: { pageIndex: 0, pageSize: 20, q: name } });
      const body = await rows.json();
      expect(body.page?.totalCount ?? 0).toBe(1);
      expect(body.data?.[0]?.displayName).toBe('Csv导入');
    } finally {
      await modal.getByRole('button', { name: '关闭' }).click();
      await expect(page.getByText('导入结果')).toHaveCount(0);
      const found = await (await page.request.get('/api/Admin/User', { params: { pageIndex: 0, pageSize: 50, q: name } })).json();
      for (const row of found.data ?? []) await pageDelete(page, `/api/Admin/User/${row.id}`);
    }
  });

  test('非法 Excel 文件给出明确错误且不落库', async ({ page }) => {
    await login(page);
    await gotoUser(page);
    const responsePromise = page.waitForResponse((res) => res.url().includes('/Admin/User/import'));
    await page.getByTestId('import-input').setInputFiles({
      name: 'broken.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from('not a workbook', 'utf-8'),
    });

    const response = await responsePromise;
    let failed = !response.ok();
    if (!failed) {
      const body = await response.json().catch(() => null);
      failed = !body || body.code !== 0;
    }
    expect(failed, `导入非法文件竟然成功：HTTP ${response.status()}`).toBe(true);

    await expect(page.getByText('导入结果')).toBeVisible({ timeout: 20_000 });
    const toast = page.getByTestId('toast').first();
    await expect(toast).toBeVisible();
    await expect(toast).not.toContainText('导入成功');
  });
});
