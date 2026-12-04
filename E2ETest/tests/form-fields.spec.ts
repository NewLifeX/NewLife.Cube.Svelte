/**
 * 表单 ItemType 与校验（《皮肤功能清单》§6.3 D-02/D-03/D-04）
 */
import { expect, test, type Page } from '@playwright/test';
import { expectToast, formItem, login, openAddModal, pageDelete, uniqueName } from './helpers';

const USER = '/api/Admin/User';

async function openAdd(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId('data-table')).toBeVisible();
  return openAddModal(page);
}

test.describe('表单 ItemType 与校验', () => {
  test('用户新增表单渲染全部字段控件', async ({ page }) => {
    await login(page);
    const modal = await openAdd(page, '/Admin/User');

    await expect(formItem(page, modal, '名称').locator('input[type="text"]').first()).toBeVisible();
    await expect(formItem(page, modal, '密码').locator('input[type="password"]')).toBeVisible();
    await expect(formItem(page, modal, '性别').locator('select')).toBeVisible();
    await expect(formItem(page, modal, '角色').locator('select')).toBeVisible();
    await expect(formItem(page, modal, '角色组').locator('select[multiple]')).toBeVisible();
    await expect(formItem(page, modal, '启用').locator('input[type="checkbox"]')).toBeAttached();
    await expect(formItem(page, modal, '年龄').locator('input[type="number"]')).toBeVisible();
    await expect(formItem(page, modal, '生日').locator('input[type="date"]')).toBeVisible();
    await expect(formItem(page, modal, '头像').locator('input[placeholder="图片地址"]')).toBeVisible();
    await expect(formItem(page, modal, '备注').locator('textarea')).toBeVisible();
    // area4：四级地区级联
    await expect(formItem(page, modal, '地区').locator('select')).toHaveCount(4);

    await modal.getByRole('button', { name: '取消', exact: true }).click();
    await expect(modal).toHaveCount(0);
  });

  test('必填校验逐字段提示并阻止提交', async ({ page }) => {
    await login(page);
    const modal = await openAdd(page, '/Admin/Parameter');
    await page.getByTestId('form-save').click();
    for (const label of ['名称', '种类', '扩展1', '扩展2', '扩展3']) {
      await expect(formItem(page, modal, label).getByRole('alert')).toContainText('不能为空');
    }
    await expect(modal).toBeVisible();

    // 参数表单其它 ItemType：大文本 / 枚举下拉 / 数值
    await expect(formItem(page, modal, '长数值').locator('textarea')).toBeVisible();
    await expect(formItem(page, modal, '种类').locator('select')).toBeVisible();
    await expect(formItem(page, modal, '扩展1').locator('input[type="number"]')).toBeVisible();
    await modal.getByRole('button', { name: '取消', exact: true }).click();
  });

  test('时长控件提交后按秒落库', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-span');
    const modal = await openAdd(page, '/Admin/AccessRule');
    const span = formItem(page, modal, '限流时间').locator('input[type="number"]');
    await expect(span).toHaveCount(3);

    await formItem(page, modal, '名称').locator('input').first().fill(name);
    await formItem(page, modal, '优先级').locator('input[type="number"]').fill('0');
    await formItem(page, modal, '拦截代码').locator('input[type="number"]').fill('0');
    await formItem(page, modal, '限流次数').locator('input[type="number"]').fill('5');
    await formItem(page, modal, '动作').locator('select').selectOption({ label: '放行' });
    await formItem(page, modal, '限流维度').locator('select').selectOption({ label: '按IP' });

    await span.nth(0).fill('1');
    await span.nth(1).fill('2');
    await span.nth(2).fill('3');
    await page.getByTestId('form-save').click();
    await expectToast(page, '新增成功');

    try {
      const found = await (await page.request.get('/api/Admin/AccessRule', { params: { pageIndex: 0, pageSize: 20, q: name } })).json();
      expect(found.page.totalCount).toBe(1);
      expect(found.data[0].limitCycle).toBe(3723);
    } finally {
      const found = await (await page.request.get('/api/Admin/AccessRule', { params: { pageIndex: 0, pageSize: 50, q: name } })).json();
      for (const row of found.data ?? []) await pageDelete(page, `/api/Admin/AccessRule/${row.id}`);
    }
  });

  test('服务端校验失败在表单内提示', async ({ page }) => {
    await login(page);
    const modal = await openAdd(page, '/Admin/User');
    await formItem(page, modal, '名称').locator('input').first().fill('admin');
    await formItem(page, modal, '密码').locator('input[type="password"]').fill('admin123');
    await formItem(page, modal, '性别').locator('select').selectOption({ label: '男' });
    await page.getByTestId('form-save').click();

    const alert = modal.getByRole('alert');
    await expect(alert).toBeVisible({ timeout: 15_000 });
    await expect(alert).toContainText(/失败|已存在|UNIQUE|重复/);
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: '取消', exact: true }).click();
  });

  test('表单提交按字段类型归一化并真实落库', async ({ page }) => {
    await login(page);
    const name = uniqueName('e2e6-form');
    const modal = await openAdd(page, '/Admin/User');
    await formItem(page, modal, '名称').locator('input').first().fill(name);
    await formItem(page, modal, '密码').locator('input[type="password"]').fill('admin123');
    await formItem(page, modal, '性别').locator('select').selectOption({ label: '男' });
    await formItem(page, modal, '角色').locator('select').selectOption({ label: '普通用户' });
    await formItem(page, modal, '角色组').locator('select[multiple]').selectOption(['4']);
    await formItem(page, modal, '年龄').locator('input[type="number"]').fill('30');
    await formItem(page, modal, '扩展1').locator('input[type="number"]').fill('7');
    await formItem(page, modal, '扩展3').locator('input[type="number"]').fill('1.5');
    await formItem(page, modal, '启用').locator('input[type="checkbox"]').check({ force: true });
    await formItem(page, modal, '生日').locator('input[type="date"]').fill('2000-01-02');
    await formItem(page, modal, '头像').locator('input[placeholder="图片地址"]').fill('/images/e2e-avatar.png');
    await formItem(page, modal, '备注').locator('textarea').fill('<b>富文本备注</b>');
    await page.getByTestId('form-save').click();
    await expectToast(page, '新增成功');

    try {
      const found = await (await page.request.get(USER, { params: { pageIndex: 0, pageSize: 20, q: name } })).json();
      expect(found.page.totalCount).toBe(1);
      const row = (await (await page.request.get(`${USER}/${found.data[0].id}`)).json()).data;
      expect(row.sex).toBe(1);
      expect(row.roleId).toBe(3);
      // 年龄由后端按生日重算，这里用扩展字段验证数值归一化
      expect(row.ex1).toBe(7);
      expect(row.ex3).toBe(1.5);
      expect(row.enable).toBe(true);
      expect(row.avatar).toContain('e2e-avatar.png');
      expect(String(row.birthday)).toContain('2000-01-02');
      expect(row.remark).toContain('富文本备注');
    } finally {
      const found = await (await page.request.get(USER, { params: { pageIndex: 0, pageSize: 50, q: name } })).json();
      for (const row of found.data ?? []) await pageDelete(page, `${USER}/${row.id}`);
    }
  });
});
