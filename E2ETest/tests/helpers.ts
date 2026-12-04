import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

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

/** 通过 API 创建字典参数（名称/种类为后端必填，其余缺省） */
export async function apiCreateParameter(page: Page, name: string, extra: Record<string, unknown> = {}) {
  const res = await page.request.post('/api/Admin/Parameter', {
    data: { Name: name, Kind: 0, Ex1: 0, Ex2: 0, Ex3: 0, ...extra },
  });
  expect(res.ok(), `POST /api/Admin/Parameter HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, JSON.stringify(json)).toBe(0);
  return json.data as { id: number; name: string };
}

/** 通过 API 删除字典参数（容忍不存在） */
export async function apiDeleteParameter(page: Page, id: number) {
  const res = await page.request.delete(`/api/Admin/Parameter/${id}`);
  return res.ok();
}

/** 表格数据行（带 data-row-key，排除空状态与统计行） */
export function tableRows(page: Page) {
  return page.locator('[data-testid="data-table"] tbody tr[data-row-key]');
}

/** 按名称搜索 */
export async function searchKeyword(page: Page, keyword: string) {
  await page.getByTestId('search-keyword').fill(keyword);
  await page.getByTestId('search-submit').click();
}

/** 展开高级搜索，让被折叠的搜索字段全部渲染 */
export async function showAdvancedSearch(page: Page) {
  const button = page.getByTestId('search-advanced');
  if ((await button.count()) === 0) return;
  if ((await button.innerText()).includes('高级')) await button.click();
  await expect(button).toContainText('收起');
}

/** 搜索区字段容器（按标签文字定位） */
export function searchField(page: Page, label: string) {
  return page.locator('.search-field').filter({ hasText: label }).first();
}

/** 忽略结果地删除资源（用例清理用） */
export async function pageDelete(page: Page, url: string) {
  await page.request.delete(url);
}

/** 通过 API 创建用户（名称唯一，角色默认普通用户） */
export async function apiCreateUser(page: Page, name: string, extra: Record<string, unknown> = {}) {
  const res = await page.request.post('/api/Admin/User', {
    data: { Name: name, Password: 'admin123', DisplayName: name, Sex: 1, Enable: true, RoleId: 3, ...extra },
  });
  const json = await res.json();
  expect(json.code, JSON.stringify(json)).toBe(0);
  return json.data as { id: number; name: string };
}

/** 通过 API 查询列表 */
export async function apiFind(page: Page, url: string, params: Record<string, unknown> = {}) {
  const res = await page.request.get(url, { params: { pageIndex: 0, pageSize: 50, ...params } });
  expect(res.ok(), `GET ${url} HTTP ${res.status()}`).toBeTruthy();
  return (await res.json()) as { data?: Array<Record<string, any>>; page?: { totalCount?: number } };
}

/** 表单字段容器：标签在 .form-field 内，控件紧随其后 */
export function formItem(page: Page, modal: Locator, label: string) {
  const labelLocator = page.locator('label').filter({ hasText: new RegExp(`^\\s*${label}\\s*\\*?\\s*$`) });
  return modal.locator('.form-field').filter({ has: labelLocator }).first();
}
