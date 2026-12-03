import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:7125';

/** 生成带唯一后缀的测试数据名称，避免与真实数据冲突 */
export function uniqueName(prefix = 'E2E') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** 收集页面异常；忽略静态资源 404 与可选接口失败 */
export function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (text.includes('Failed to load resource')) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

/** 密码登录并等待离开登录页 */
export async function login(page: Page, username = 'admin', password = 'admin') {
  await page.goto('/login');
  await page.getByPlaceholder('请输入用户名').fill(username);
  await page.getByPlaceholder('请输入密码').fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
}

/** 等待皮肤全局提示出现 */
export async function expectToast(page: Page, text: string | RegExp) {
  const toast = page.locator('[data-testid="toast"]').filter({ hasText: text }).first();
  await expect(toast).toBeVisible();
}

/** 打开新增弹窗 */
export async function openAddModal(page: Page) {
  await page.getByTestId('add-button').click();
  const modal = page.getByTestId('form-modal');
  await expect(modal).toBeVisible();
  return modal;
}

/** 通过 API 创建学生，要求 code=0 */
export async function apiCreateStudent(page: Page, name: string, extra: Record<string, unknown> = {}) {
  const res = await page.request.post('/api/School/Student', {
    data: { Name: name, Sex: 1, Age: 18, Weight: 60.5, Amount: 100.5, Enable: true, ...extra },
  });
  expect(res.ok(), `POST /api/School/Student HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, JSON.stringify(json)).toBe(0);
  return json.data as { id: number; name: string };
}

/** 通过 API 删除学生（容忍不存在） */
export async function apiDeleteStudent(page: Page, id: number) {
  const res = await page.request.delete(`/api/School/Student/${id}`);
  return res.ok();
}

/** 通过 API 查询学生列表 */
export async function apiListStudents(page: Page, params: Record<string, unknown> = {}) {
  const res = await page.request.get('/api/School/Student', { params: { pageIndex: 0, pageSize: 100, ...params } });
  expect(res.ok()).toBeTruthy();
  return res.json();
}

/** 表格数据行（带 data-row-key，排除空状态与统计行） */
export function tableRows(page: Page) {
  return page.locator('[data-testid="data-table"] tbody tr[data-row-key]');
}

/** 按名称搜索 */
export async function searchKeyword(page: Page, keyword: string) {
  await page.getByTestId('search-keyword').fill(keyword);
  await page.getByRole('button', { name: '搜索', exact: true }).click();
}
