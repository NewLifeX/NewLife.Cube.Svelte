import { expect, test } from '@playwright/test';
import { expectToast, login, uniqueName } from './helpers';

test.describe('账号中心', () => {
  test('个人资料展示并保存昵称', async ({ page }) => {
    await login(page);
    await page.goto('/account/profile');
    await expect(page.getByRole('heading', { name: '个人资料' })).toBeVisible();

    const nameInput = page.getByTestId('profile-display-name');
    const original = await nameInput.inputValue();
    const nickname = uniqueName('昵称');
    try {
      await nameInput.fill(nickname);
      await page.getByTestId('profile-save').click();
      await expectToast(page, '资料已保存');

      await page.reload();
      await expect(page.getByTestId('profile-display-name')).toHaveValue(nickname);
    } finally {
      await page.getByTestId('profile-display-name').fill(original);
      await page.getByTestId('profile-save').click();
      await expectToast(page, '资料已保存');
    }
  });

  test('安全设置展示账号信息、密码校验与注销入口', async ({ page }) => {
    await login(page);
    await page.goto('/account/security');
    await expect(page.getByRole('heading', { name: '账号安全' })).toBeVisible();
    await expect(page.getByText('admin').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: '修改密码' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '二步验证（MFA）' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '第三方账号绑定' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '注销账号' })).toBeVisible();

    // 空密码提交：按站点安全策略提示
    await page.getByTestId('security-change-password').click();
    await expect(page.getByText('请输入密码').first()).toBeVisible();

    // 新密码过短
    await page.getByTestId('security-new-password').fill('abc');
    await page.getByTestId('security-confirm-password').fill('abc');
    await page.getByTestId('security-change-password').click();
    await expect(page.getByText(/密码不符合要求|密码不少于/).first()).toBeVisible();
  });

  test('注销账号需要二次确认，可取消', async ({ page }) => {
    await login(page);
    await page.goto('/account/security');
    await page.getByTestId('security-close-account').click();
    await expect(page.getByText('注销后账号将被禁用且数据不可恢复，确认继续？')).toBeVisible();
    await page.getByRole('button', { name: '取消', exact: true }).last().click();
    await expect(page.getByText('注销后账号将被禁用且数据不可恢复，确认继续？')).toHaveCount(0);
  });
});
