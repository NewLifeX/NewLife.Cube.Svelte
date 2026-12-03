import { expect, test } from '@playwright/test';
import { apiCreateStudent, apiDeleteStudent, login, tableRows, uniqueName } from './helpers';

test.describe('实体列表增强', () => {
  test('列表加载、分页与统计信息', async ({ page }) => {
    await login(page);
    const name = uniqueName('列表');
    const student = await apiCreateStudent(page, name);
    try {
      await page.goto('/School/Student');
      await expect(tableRows(page).filter({ hasText: name })).toBeVisible();
      await expect(page.getByText(/共 \d+ 条/)).toBeVisible();
      await expect(page.locator('select').filter({ hasText: '条/页' })).toHaveCount(1);
    } finally {
      await apiDeleteStudent(page, student.id);
    }
  });

  test('列设置可隐藏列并按页面持久化', async ({ page }) => {
    await login(page);
    await page.goto('/School/Student');
    await expect(page.getByTestId('data-table')).toBeVisible();

    const table = page.getByTestId('data-table');
    await expect(table.getByRole('columnheader', { name: '地址' })).toBeVisible();
    await page.getByTestId('column-setting-trigger').click();
    await page.getByRole('checkbox', { name: '地址' }).click();
    await expect(table.getByRole('columnheader', { name: '地址' })).toHaveCount(0);

    const prefs = await page.evaluate(() => localStorage.getItem('cube-svelte.columns./School/Student'));
    expect(prefs).toContain('Address');

    await page.reload();
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByTestId('data-table').getByRole('columnheader', { name: '地址' })).toHaveCount(0);

    // 恢复默认
    await page.getByTestId('column-setting-trigger').click();
    await page.getByRole('button', { name: '恢复默认' }).click();
    await expect(page.getByTestId('data-table').getByRole('columnheader', { name: '地址' })).toBeVisible();
  });

  test('导出格式包含 Excel/CSV/JSON/XML/Zip', async ({ page }) => {
    await login(page);
    await page.goto('/School/Student');
    await expect(page.getByTestId('data-table')).toBeVisible();
    const select = page.getByTestId('export-select');
    await expect(select).toBeVisible();
    const labels = await select.locator('option').allTextContents();
    expect(labels).toEqual(['导出…', '导出 Excel', '导出 CSV', '导出 JSON', '导出 XML', '导出 Zip']);
  });

  test('管理员可看到开发操作入口', async ({ page }) => {
    await login(page);
    await page.goto('/School/Student');
    await expect(page.getByTestId('develop-menu')).toBeVisible();
    await expect(page.getByRole('button', { name: '备份数据' })).toBeVisible();
    await expect(page.getByRole('button', { name: '清空数据表' })).toBeVisible();
  });

  test('表格与图表视图切换', async ({ page }) => {
    await login(page);
    await page.goto('/School/Student');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await page.getByTestId('view-toggle').click();
    await expect(page.getByTestId('data-table')).toHaveCount(0);
    await expect(page.getByText('暂无图表')).toBeVisible();

    await page.getByTestId('view-toggle').click();
    await expect(page.getByTestId('data-table')).toBeVisible();
  });

  test('表头排序切换升降序', async ({ page }) => {
    await login(page);
    await page.goto('/School/Student');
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
    await page.goto('/School/TestConfig');
    await expect(page.getByRole('heading', { name: 'IoTSetting' })).toBeVisible();
    await expect(page.getByText('RPC服务端口').first()).toBeVisible();
    const save = page.getByRole('button', { name: '保存' });
    await expect(save).toBeVisible();

    // 原值保存，验证配置页提交链路（不修改实际配置项）
    await save.click();
    await expect(page.getByTestId('toast').filter({ hasText: '保存成功' })).toBeVisible();
  });

  test('元数据不可用的路径给出友好降级', async ({ page }) => {
    await login(page);
    await page.goto('/NotExists/Page');
    await expect(page.getByText('页面暂不支持')).toBeVisible();
  });
});
