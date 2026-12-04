/**
 * 通知接口与展示辅助。
 *
 * 共享包未封装通知域，这里按 Cube 现有 `/Notify/*` 端点补请求层。
 * 所有请求都走 `api.client`，由共享包注入 Authorization 与统一信封处理。
 */
import type { ApiResponse } from '@newlifex/cube';
import { getApi } from '#lib/api.ts';
import { tx } from './i18n.ts';

/** 站内信记录 */
export interface NotifyItem {
  id: number;
  bizId?: string;
  shared?: boolean;
  title?: string;
  content?: string;
  category?: string;
  level?: string;
  link?: string;
  read?: boolean;
  readTime?: string;
  readChannel?: string;
  handled?: boolean;
  handledBy?: string;
  handledTime?: string;
  createTime?: string;
}

/** 分页列表 */
export interface NotifyPage {
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  items: NotifyItem[];
}

/** 分类偏好 */
export interface NotifyPreference {
  category: string;
  channels: string[];
}

/** 通知渠道：label 为中文源文键，渲染处用 $t 翻译 */
export const NOTIFY_CHANNELS = [
  { key: 'InApp', label: '站内' },
  { key: 'Mail', label: '邮件' },
  { key: 'Sms', label: '短信' },
  { key: 'AppPush', label: '移动推送' },
] as const;

/** 分类词条：与后端 Preferences 返回的分类一致 */
export const NOTIFY_CATEGORIES = ['System', 'Business', 'Security', 'Task', 'Marketing'] as const;

/** 分类 → 中文名 */
export function categoryLabel(category?: string | null): string {
  switch ((category ?? '').toLowerCase()) {
    case 'system':
      return tx('系统');
    case 'business':
      return tx('业务');
    case 'security':
      return tx('安全');
    case 'task':
      return tx('任务');
    case 'marketing':
      return tx('营销');
    default:
      return category || tx('系统');
  }
}

/** 分类 → 语义色 */
export function categoryColor(category?: string | null): string {
  switch ((category ?? '').toLowerCase()) {
    case 'security':
      return '#ef4444';
    case 'business':
      return '#0ea5e9';
    case 'task':
      return '#f59e0b';
    case 'marketing':
      return '#8b5cf6';
    default:
      return '#64748b';
  }
}

/** 级别 → 语义色 */
export function levelColor(level?: string | null): string {
  switch ((level ?? '').toLowerCase()) {
    case 'error':
    case 'fatal':
    case 'high':
      return '#ef4444';
    case 'warn':
    case 'warning':
    case 'middle':
      return '#f59e0b';
    default:
      return '#0ea5e9';
  }
}

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / 日期 */
export function formatRelativeTime(value?: string | null, now = Date.now()): string {
  if (!value) return '';
  const text = String(value);
  const date = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) ? new Date(text.replace(' ', 'T')) : new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  const diff = Math.max(0, now - date.getTime());
  if (diff < 60_000) return tx('刚刚');
  if (diff < 3_600_000) return tx('{0} 分钟前', Math.floor(diff / 60_000));
  if (diff < 86_400_000) return tx('{0} 小时前', Math.floor(diff / 3_600_000));
  if (diff < 7 * 86_400_000) return tx('{0} 天前', Math.floor(diff / 86_400_000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 统一取信封 data */
async function unwrap<T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> {
  const response = await promise;
  return response.data?.data as T;
}

/** 未读数 */
export async function fetchNotifyCount(): Promise<number> {
  const data = await unwrap<{ count: number }>(getApi().client.get('/Notify/Count'));
  return Number(data?.count ?? 0);
}

/** 最近未读 */
export async function fetchNotifyRecent(size = 10): Promise<NotifyItem[]> {
  const data = await unwrap<NotifyItem[]>(getApi().client.get('/Notify/Recent', { params: { size } }));
  return Array.isArray(data) ? data : [];
}

/** 分页查询 */
export async function fetchNotifyList(params: {
  pageIndex?: number;
  pageSize?: number;
  category?: string;
  read?: boolean | null;
  start?: string;
  end?: string;
  key?: string;
}): Promise<NotifyPage> {
  const data = await unwrap<NotifyPage>(getApi().client.get('/Notify/List', { params }));
  return {
    pageIndex: Number(data?.pageIndex ?? 1),
    pageSize: Number(data?.pageSize ?? 20),
    totalCount: Number(data?.totalCount ?? 0),
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

/** 增量拉取（SSE 断线轮询兜底） */
export async function fetchNotifyIncremental(lastId = 0, size = 20): Promise<NotifyItem[]> {
  const data = await unwrap<NotifyItem[]>(getApi().client.get('/Notify/Incremental', { params: { lastId, size } }));
  return Array.isArray(data) ? data : [];
}

/** 标记已读 */
export async function markNotifyRead(item: Pick<NotifyItem, 'id' | 'bizId'>, channel = 'InApp'): Promise<void> {
  await getApi().client.post('/Notify/Read', { id: item.id, bizId: item.bizId, channel });
}

/** 全部已读 */
export async function markAllNotifyRead(): Promise<number> {
  const data = await unwrap<{ count: number }>(getApi().client.post('/Notify/ReadAll'));
  return Number(data?.count ?? 0);
}

/** 处理通知 */
export async function handleNotify(bizId: string, result: string): Promise<void> {
  await getApi().client.post('/Notify/Handle', { bizId, result });
}

/** 删除通知 */
export async function deleteNotify(id: number): Promise<void> {
  await getApi().client.post('/Notify/Delete', { id });
}

/** 分类偏好 */
export async function fetchNotifyPreferences(): Promise<NotifyPreference[]> {
  const data = await unwrap<NotifyPreference[]>(getApi().client.get('/Notify/Preferences'));
  return Array.isArray(data) ? data : [];
}

/** 保存偏好 */
export async function saveNotifyPreference(category: string, channels: string[]): Promise<void> {
  await getApi().client.post('/Notify/SavePreferences', { category, channels: channels.join(',') });
}

/** 注册移动端设备 */
export async function registerNotifyDevice(token: string, platform: string): Promise<void> {
  await getApi().client.post('/Notify/RegisterDevice', { token, platform });
}

/** 注销移动端设备 */
export async function unregisterNotifyDevice(token: string): Promise<void> {
  await getApi().client.post('/Notify/UnregisterDevice', { token });
}

/** 签发一次性 SSE 票据 */
export async function fetchNotifyStreamTicket(): Promise<string> {
  const data = await unwrap<{ ticket: string; expiresIn: number }>(getApi().client.post('/Notify/StreamTicket'));
  return data?.ticket ?? '';
}

/** SSE 地址；票据一次性使用，不携带访问令牌 */
export function buildNotifyStreamUrl(ticket: string, lastId = 0): string {
  const params = new URLSearchParams({ ticket });
  if (lastId > 0) params.set('lastId', String(lastId));
  return `/Notify/Stream?${params.toString()}`;
}
