import { expect, test, type Locator } from '@playwright/test';
import { apiCreateParameter, apiDeleteParameter, expectToast, login, openAddModal, tableRows, uniqueName } from './helpers';

const pagePath = '/Admin/Parameter';

/** 字段控件：标签是字段容器内的 label，控件紧随其后（皮肤未给控件设置 id） */
function fieldControl(modal: Locator, label: string) {
  return modal
    .locator('label')
    .filter({ hasText: new RegExp(`^${label}`) })
    .first()
    .locator('..')
    .locator('input, select, textarea')
    .first();
}

/** 新增参数：名称/种类必填，扩展1~3 在后端元数据中为必填 */
async function fillParameterForm(modal: Locator, name: string) {
  await fieldControl(modal, '名称').fill(name);
  await fieldControl(modal, '种类').selectOption({ label: '普通' });
  for (const label of ['扩展1', '扩展2', '扩展3']) {
    await fieldControl(modal, label).fill('0');
  }
}

test.describe('表单与 CRUD', () => {
  test('新增表单必填校验并逐字段提示', async ({ page }) => {
    await login(page);
    await page.goto(pagePath);
    const modal = await openAddModal(page);

    await page.getByTestId('form-save').click();
    await expect(modal.getByRole('alert').first()).toContainText('名称不能为空');
    await expect(modal.getByText('名称不能为空', { exact: true }).first()).toBeVisible();
    await expect(modal.getByText('种类不能为空', { exact: true }).first()).toBeVisible();
    await expect(modal.getByText('扩展1不能为空', { exact: true }).first()).toBeVisible();
    await expect(modal.getByText('扩展2不能为空', { exact: true }).first()).toBeVisible();
    await expect(modal.getByText('扩展3不能为空', { exact: true }).first()).toBeVisible();
    await expect(modal).toBeVisible();
  });

  test('新增、编辑、详情与删除完整流程', async ({ page }) => {
    await login(page);
    const name = uniqueName('CRUD');
    const updated = `${name}_改`;
    await page.goto(pagePath);

    // 新增
    let modal = await openAddModal(page);
    await fillParameterForm(modal, name);
    await page.getByTestId('form-save').click();
    await expectToast(page, '新增成功');
    await expect(modal).toHaveCount(0);

    let row = tableRows(page).filter({ hasText: name });
    await expect(row).toBeVisible();

    // 编辑
    await row.getByRole('button', { name: '编辑' }).click();
    modal = page.getByTestId('form-modal');
    await expect(modal).toBeVisible();
    await fieldControl(modal, '名称').fill(updated);
    await page.getByTestId('form-save').click();
    await expectToast(page, '编辑成功');
    row = tableRows(page).filter({ hasText: updated });
    await expect(row).toBeVisible();

    // 详情
    await row.getByRole('button', { name: '详情' }).click();
    const detail = page.getByTestId('detail-modal');
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(updated);
    await detail.locator('button.btn-outline').filter({ hasText: '关闭' }).click();
    await expect(detail).toHaveCount(0);

    // 删除
    await row.getByRole('button', { name: '删除' }).click();
    await page.getByRole('button', { name: '删除', exact: true }).last().click();
    await expectToast(page, '删除成功');
    await expect(tableRows(page).filter({ hasText: updated })).toHaveCount(0);
  });

  test('批量删除选中记录', async ({ page }) => {
    await login(page);
    const firstName = uniqueName('批删A');
    const secondName = uniqueName('批删B');
    const first = await apiCreateParameter(page, firstName);
    const second = await apiCreateParameter(page, secondName);
    try {
      await page.goto(pagePath);
      const rows = tableRows(page);
      await rows.filter({ hasText: firstName }).getByRole('checkbox').check();
      await rows.filter({ hasText: secondName }).getByRole('checkbox').check();
      await page.getByRole('button', { name: '批量删除', exact: true }).click();
      await page.getByRole('button', { name: '删除', exact: true }).last().click();
      await expectToast(page, '批量删除成功');
      await expect(tableRows(page).filter({ hasText: firstName })).toHaveCount(0);
      await expect(tableRows(page).filter({ hasText: secondName })).toHaveCount(0);
    } finally {
      await apiDeleteParameter(page, first.id);
      await apiDeleteParameter(page, second.id);
    }
  });

  test('关键字搜索过滤数据', async ({ page }) => {
    await login(page);
    const name = uniqueName('搜索');
    const parameter = await apiCreateParameter(page, name);
    try {
      await page.goto(pagePath);
      await page.getByTestId('search-keyword').fill(name);
      await page.getByRole('button', { name: '搜索', exact: true }).click();
      await expect(tableRows(page).filter({ hasText: name })).toBeVisible();
      await expect(tableRows(page)).toHaveCount(1);

      await page.getByRole('button', { name: '重置', exact: true }).click();
      await expect(tableRows(page).filter({ hasText: name })).toBeVisible();
    } finally {
      await apiDeleteParameter(page, parameter.id);
    }
  });
});
