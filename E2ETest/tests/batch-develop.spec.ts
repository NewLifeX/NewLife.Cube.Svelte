/**
 * 批量操作与开发操作（《皮肤功能清单》§6.3 C-08/C-09/C-10）
 */
import { expect, test, type Page } from '@playwright/test';
import { apiCreateParameter, apiCreateUser, apiDeleteParameter, expectToast, login, pageDelete, tableRows, uniqueName } from './helpers';

const USER = '/api/Admin/User';

async function expectEnable(page: Page, ids: Array<unknown>, enable: boolean) {
  await expect
    .poll(
      async () => {
        for (const id of ids) {
          const res = await page.request.get(`${USER}/${id}`);
          const json = await res.json();
          if (json.data?.enable !== enable) return false;
        }
        return true;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

test.describe('批量与开发操作', () => {
  test('批量启用与批量停用', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-batch');
    const first = await apiCreateUser(page, `${prefix}-a`, { Enable: false });
    const second = await apiCreateUser(page, `${prefix}-b`, { Enable: false });
    try {
      await page.goto('/Admin/User');
      await expect(page.getByTestId('data-table')).toBeVisible();
      await page.getByTestId('search-keyword').fill(prefix);
      await page.getByTestId('search-submit').click();
      const rows = tableRows(page).filter({ hasText: prefix });
      await expect(rows).toHaveCount(2);
      await rows.nth(0).getByRole('checkbox').check();
      await rows.nth(1).getByRole('checkbox').check();
      await expect(page.getByTestId('batch-bar')).toContainText('2');

      await page.getByTestId('batch-bar').getByRole('button', { name: '批量启用' }).click();
      await expectToast(page, '批量启用成功');
      await expectEnable(page, [first.id, second.id], true);

      const rows2 = tableRows(page).filter({ hasText: prefix });
      await rows2.nth(0).getByRole('checkbox').check();
      await rows2.nth(1).getByRole('checkbox').check();
      await page.getByTestId('batch-bar').getByRole('button', { name: '批量停用' }).click();
      await expectToast(page, '批量停用成功');
      await expectEnable(page, [first.id, second.id], false);
    } finally {
      await pageDelete(page, `${USER}/${first.id}`);
      await pageDelete(page, `${USER}/${second.id}`);
    }
  });

  test('批量删除选中记录', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-bdel');
    const first = await apiCreateParameter(page, `${prefix}-a`);
    const second = await apiCreateParameter(page, `${prefix}-b`);
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.getByTestId('data-table')).toBeVisible();
      await page.getByTestId('search-keyword').fill(prefix);
      await page.getByTestId('search-submit').click();
      const rows = tableRows(page).filter({ hasText: prefix });
      await expect(rows).toHaveCount(2);
      await rows.nth(0).getByRole('checkbox').check();
      await rows.nth(1).getByRole('checkbox').check();

      await page.getByTestId('batch-bar').getByRole('button', { name: '批量删除' }).click();
      const confirm = page.locator('.card.m-4.max-w-sm');
      await expect(confirm).toContainText('确认删除选中的 2 条记录');
      await confirm.getByRole('button', { name: '删除', exact: true }).click();
      await expectToast(page, '批量删除成功');
      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(0);
    } finally {
      await apiDeleteParameter(page, first.id);
      await apiDeleteParameter(page, second.id);
    }
  });

  test('按查询条件删除全部', async ({ page }) => {
    await login(page);
    const prefix = uniqueName('e2e6-dall');
    const first = await apiCreateUser(page, `${prefix}-a`);
    const second = await apiCreateUser(page, `${prefix}-b`);
    try {
      await page.goto('/Admin/User');
      await expect(page.getByTestId('data-table')).toBeVisible();
      await page.getByTestId('search-keyword').fill(prefix);
      await page.getByTestId('search-submit').click();
      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(2);

      await page.getByTestId('delete-all').click();
      const confirm = page.locator('.card.m-4.max-w-sm');
      await expect(confirm).toContainText('请输入「删除」确认');
      const submit = confirm.getByRole('button', { name: '确认', exact: true });
      await expect(submit).toBeDisabled();
      await page.getByTestId('delete-all-confirm').fill('删除');
      await expect(submit).toBeEnabled();
      await submit.click();
      await expectToast(page, '已按当前条件删除全部数据');
      await expect(tableRows(page).filter({ hasText: prefix })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${first.id}`);
      await pageDelete(page, `${USER}/${second.id}`);
    }
  });

  test('备份/还原/清空表入口可见且二次确认', async ({ page }) => {
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    await page.getByTestId('develop-menu').click();
    for (const item of ['备份数据', '备份并导出', '还原备份', '清空数据表']) {
      await expect(page.getByRole('button', { name: item, exact: true })).toBeVisible();
    }

    await page.getByRole('button', { name: '还原备份', exact: true }).click();
    const restore = page.locator('.card.m-4.max-w-sm');
    await expect(restore).toContainText('还原备份');
    await restore.getByRole('button', { name: '取消', exact: true }).click();
    await expect(restore).toHaveCount(0);

    await page.getByTestId('develop-menu').click();
    await page.getByRole('button', { name: '清空数据表', exact: true }).click();
    const clear = page.locator('.card.m-4.max-w-sm');
    await expect(clear).toContainText('不可恢复');
    await clear.getByRole('button', { name: '取消', exact: true }).click();
    await expect(clear).toHaveCount(0);
    await expect(page.getByTestId('data-table')).toBeVisible();
  });
});
