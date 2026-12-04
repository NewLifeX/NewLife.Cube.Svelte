import { expect, test } from '@playwright/test';
import { collectPageErrors, login } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('认证与会话', () => {
  test('登录页加载正常且无脚本错误', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/login');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('新生命用户中心');
    await expect(page.getByPlaceholder('请输入用户名')).toBeVisible();
    await expect(page.getByPlaceholder('请输入密码')).toBeVisible();
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '注册账号' })).toBeVisible();
    await expect(page.getByRole('button', { name: '新生命用户中心' })).toBeVisible();
    // 短信/邮件通道关闭时不显示忘记密码入口
    await expect(page.getByRole('link', { name: '忘记密码？' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('空表单提交给出提示且停留在登录页', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.getByTestId('login-error')).toContainText('请输入用户名和密码');
    await expect(page).toHaveURL(/\/login/);
  });

  test('错误密码提示失败并停留在登录页', async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('请输入用户名').fill('admin');
    await page.getByPlaceholder('请输入密码').fill('e2e-wrong-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.getByTestId('login-error')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/login/);
  });

  test('密码登录成功进入工作台并加载聚合数据', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('heading', { level: 2 })).toContainText('管理员');
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.getByTestId('menu-search-trigger')).toBeVisible();
    const sidebar = page.locator('aside').first();
    await expect(sidebar.getByText('系统管理', { exact: true })).toBeVisible();
  });

  test('未登录访问受保护页面跳转登录页并携带回跳地址', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page).toHaveURL(/\/login\?redirect=/, { timeout: 15_000 });
    await expect(page.getByPlaceholder('请输入用户名')).toBeVisible();
  });

  test('登录后回跳到原访问页面', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page).toHaveURL(/\/login\?redirect=/, { timeout: 15_000 });
    await page.getByPlaceholder('请输入用户名').fill('admin');
    await page.getByPlaceholder('请输入密码').fill('admin');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await page.waitForURL('**/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
  });

  test('注册页加载并校验密码一致性', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: '注册账号' })).toBeVisible();
    await page.getByRole('button', { name: '立即注册' }).click();
    await expect(page.locator('[role="alert"]').first()).toContainText('请输入密码');

    const passwords = page.locator('input[type="password"]');
    await passwords.nth(0).fill('abc12345');
    await passwords.nth(1).fill('abc12346');
    await page.getByRole('button', { name: '立即注册' }).click();
    await expect(page.locator('[role="alert"]').first()).toContainText('两次密码输入不一致');
  });

  test('找回密码页在无短信/邮件通道时给出提示', async ({ page }) => {
    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: '找回密码' })).toBeVisible();
    await expect(page.getByText('站点未开启短信或邮件通道，暂不支持自助重置密码，请联系管理员')).toBeVisible();
  });

  test('账号激活页可用并包含渠道与验证码字段', async ({ page }) => {
    await page.goto('/activate');
    await expect(page.getByRole('heading', { name: '账号激活' })).toBeVisible();
    await expect(page.getByPlaceholder('请输入注册时使用的邮箱或手机号')).toBeVisible();
    await expect(page.getByRole('button', { name: '获取验证码' })).toBeVisible();
  });

  test('退出登录后回到登录页且受保护页面不可访问', async ({ page }) => {
    await login(page);
    await page.getByTestId('user-menu').click();
    await page.getByRole('button', { name: '退出登录' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByPlaceholder('请输入用户名')).toBeVisible();
    await page.goto('/Admin/User');
    await expect(page).toHaveURL(/\/login/);
  });
});
