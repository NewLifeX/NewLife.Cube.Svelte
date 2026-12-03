import { expect, test } from '@playwright/test';
import { apiCreateStudent, apiDeleteStudent, expectToast, login, openAddModal, tableRows, uniqueName } from './helpers';

test.describe('表单与 CRUD', () => {
  test('新增表单必填校验并逐字段提示', async ({ page }) => {
    await login(page);
    await page.goto('/School/Student');
    const modal = await openAddModal(page);

    await page.getByTestId('form-save').click();
    await expect(modal.getByRole('alert').first()).toContainText('性别不能为空');
    await expect(modal.getByText('年龄不能为空', { exact: true })).toBeVisible();
    await expect(modal.getByText('体重不能为空', { exact: true })).toBeVisible();
    await expect(modal.getByText('存款不能为空', { exact: true })).toBeVisible();
    await expect(modal).toBeVisible();
  });

  test('新增、编辑、详情与删除完整流程', async ({ page }) => {
    await login(page);
    const name = uniqueName('CRUD');
    const updated = `${name}_改`;
    await page.goto('/School/Student');

    // 新增
    let modal = await openAddModal(page);
    await modal.getByPlaceholder('请输入名称').fill(name);
    await modal.getByRole('combobox').filter({ hasText: '请选择性别' }).selectOption({ label: '男' });
    await modal.getByPlaceholder('请输入年龄').fill('18');
    await modal.getByPlaceholder('请输入体重').fill('60.5');
    await modal.getByPlaceholder('请输入存款').fill('100.5');
    await page.getByTestId('form-save').click();
    await expectToast(page, '新增成功');
    await expect(modal).toHaveCount(0);

    let row = tableRows(page).filter({ hasText: name });
    await expect(row).toBeVisible();

    // 编辑
    await row.getByRole('button', { name: '编辑' }).click();
    modal = page.getByTestId('form-modal');
    await expect(modal).toBeVisible();
    await modal.getByPlaceholder('请输入名称').fill(updated);
    await page.getByTestId('form-save').click();
    await expectToast(page, '编辑成功');
    row = tableRows(page).filter({ hasText: updated });
    await expect(row).toBeVisible();

    // 详情
    await row.getByRole('button', { name: '详情' }).click();
    const detail = page.getByTestId('detail-modal');
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(updated);
    await detail.getByRole('button', { name: '关闭' }).click();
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
    const first = await apiCreateStudent(page, firstName);
    const second = await apiCreateStudent(page, secondName);
    try {
      await page.goto('/School/Student');
      const rows = tableRows(page);
      await rows.filter({ hasText: firstName }).getByRole('checkbox').check();
      await rows.filter({ hasText: secondName }).getByRole('checkbox').check();
      await page.getByRole('button', { name: /批量删除\(2\)/ }).click();
      await page.getByRole('button', { name: '删除', exact: true }).last().click();
      await expectToast(page, '批量删除成功');
      await expect(tableRows(page).filter({ hasText: firstName })).toHaveCount(0);
      await expect(tableRows(page).filter({ hasText: secondName })).toHaveCount(0);
    } finally {
      await apiDeleteStudent(page, first.id);
      await apiDeleteStudent(page, second.id);
    }
  });

  test('关键字搜索过滤数据', async ({ page }) => {
    await login(page);
    const name = uniqueName('搜索');
    const student = await apiCreateStudent(page, name);
    try {
      await page.goto('/School/Student');
      await page.getByTestId('search-keyword').fill(name);
      await page.getByRole('button', { name: '搜索', exact: true }).click();
      await expect(tableRows(page).filter({ hasText: name })).toBeVisible();
      await expect(tableRows(page)).toHaveCount(1);

      await page.getByRole('button', { name: '重置', exact: true }).click();
      await expect(tableRows(page).filter({ hasText: name })).toBeVisible();
    } finally {
      await apiDeleteStudent(page, student.id);
    }
  });
});
