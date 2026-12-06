/**
 * 我的租户：数据归一化与接口访问。
 *
 * 后端 GET /Auth/Tenants 只返回当前登录用户的成员关系，包含停用成员与停用租户。
 * 共享包 @newlifex/cube 0.2.0 只提供 user.switchTenant，没有读取列表的方法；
 * 其 switchTenant 发送 JSON body，与后端简单参数 query 绑定不一致，因此列表与切换均走通用认证请求。
 */
import { getApi } from '#lib/api.ts';
import { tx } from './i18n.ts';
import { saveTenant } from './tenant.ts';

/** 租户成员关系（字段与 /Auth/Tenants 的 items 一致） */
export interface TenantMembership {
  /** 租户编号 */
  tenantId: number;
  /** 租户编码 */
  code?: string;
  /** 租户名称 */
  name?: string;
  /** 成员关系是否启用 */
  enable?: boolean;
  /** 租户本身是否启用 */
  tenantEnable?: boolean;
  /** 租户内角色名称 */
  roleNames?: string;
  /** 加入时间 */
  joinTime?: string;
  /** 是否当前租户 */
  isCurrent?: boolean;
  /** 后端是否允许切换。成员启用且租户启用；系统管理员只看租户是否启用 */
  canSwitch?: boolean;
}

/** /Auth/Tenants 响应体 */
export interface TenantMembershipResult {
  /** 是否开启多租户 */
  enableTenant: boolean;
  /** 当前租户编号。0=管理后台 */
  currentTenantId: number;
  /** 租户模式，0=未设置，1=管理后台，2=租户 */
  tenantMode?: number;
  /** 是否系统管理员 */
  isSystemAdmin: boolean;
  /** 全部成员关系，已包含停用成员与停用租户 */
  items: TenantMembership[];
}

/** 读取对象字段，优先精确命中，兼容后端 PascalCase 序列化 */
function pick(source: Record<string, unknown>, name: string): unknown {
  if (name in source) return source[name];
  const key = Object.keys(source).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? source[key] : undefined;
}

/** 宽松布尔转换 */
function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === 'true';
}

/** 宽松数字转换，非法值回退 0 */
function toNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

/** 空值转 undefined，其余转字符串 */
function toText(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = String(value);
  return text ? text : undefined;
}

/** 归一化单条成员关系；缺少租户编号的脏数据直接丢弃 */
export function normalizeTenantMembership(value: unknown): TenantMembership | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const tenantId = toNumber(pick(item, 'tenantId'));
  if (tenantId <= 0) return null;
  return {
    tenantId,
    code: toText(pick(item, 'code')),
    name: toText(pick(item, 'name')),
    enable: toBoolean(pick(item, 'enable')),
    tenantEnable: toBoolean(pick(item, 'tenantEnable')),
    roleNames: toText(pick(item, 'roleNames')),
    joinTime: toText(pick(item, 'joinTime')),
    isCurrent: toBoolean(pick(item, 'isCurrent')),
    canSwitch: toBoolean(pick(item, 'canSwitch')),
  };
}

/** 归一化 /Auth/Tenants 响应 */
export function normalizeTenantMembershipResult(value: unknown): TenantMembershipResult {
  const data = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const rawItems = pick(data, 'items');
  const items = Array.isArray(rawItems)
    ? rawItems.map(normalizeTenantMembership).filter((item): item is TenantMembership => item !== null)
    : [];
  return {
    enableTenant: toBoolean(pick(data, 'enableTenant')),
    currentTenantId: toNumber(pick(data, 'currentTenantId')),
    tenantMode: toNumber(pick(data, 'tenantMode')),
    isSystemAdmin: toBoolean(pick(data, 'isSystemAdmin')),
    items,
  };
}

/** 租户显示名：名称优先，其次编码，最后编号 */
export function tenantLabel(item: TenantMembership): string {
  return item.name || item.code || `#${item.tenantId}`;
}

/** 成员关系与租户本身都启用 */
export function isTenantEnabled(item: TenantMembership): boolean {
  return item.enable === true && item.tenantEnable === true;
}

/** 状态词条键：租户停用优先于成员停用 */
export function tenantStatusKey(item: TenantMembership): string {
  if (item.tenantEnable !== true) return '租户已停用';
  if (item.enable !== true) return '成员已停用';
  return '启用';
}

/**
 * 是否允许切换到该租户。
 *
 * 只信任后端下发的 canSwitch，并排除当前租户；前端不自行放宽停用/非成员限制。
 */
export function canSwitchTenant(item: TenantMembership, currentTenantId?: number): boolean {
  if (!item || item.canSwitch !== true || item.isCurrent === true) return false;
  if (typeof currentTenantId === 'number' && item.tenantId === currentTenantId) return false;
  return item.tenantId > 0;
}

/** 系统管理员当前不在管理后台时，显示返回管理后台入口 */
export function canReturnToSystemConsole(result: TenantMembershipResult): boolean {
  return result.enableTenant === true && result.isSystemAdmin === true && result.currentTenantId !== 0;
}

/** 当前租户显示名：0 显示管理后台，其余按成员关系名称回退编号 */
export function currentTenantLabel(result: TenantMembershipResult): string {
  if (result.currentTenantId === 0) return tx('管理后台');
  const item = result.items.find((row) => row.isCurrent || row.tenantId === result.currentTenantId);
  return item ? tenantLabel(item) : `#${result.currentTenantId}`;
}

/** 后端未填写的日期返回 0001-01-01，统一显示为占位符 */
export function formatTenantTime(value?: string | null): string {
  const text = String(value ?? '').trim();
  if (!text || text.startsWith('0001-01-01')) return '-';
  return text.replace('T', ' ');
}

/** 提取服务端业务消息；兼容 ApiError（response 为业务体）与 axios HTTP 错误（response.data 为业务体） */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;

  const err = error as {
    message?: unknown;
    response?: { data?: unknown; message?: unknown };
  };
  const data = err.response?.data;
  const dataText = typeof data === 'string' ? data.trim() : '';
  if (dataText) return dataText;

  const body = data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined;
  const bodyMessage =
    textMessage(body?.message) || textMessage(body?.description) || textMessage(body?.detailsMessage);
  if (bodyMessage) return bodyMessage;

  // ApiError 的 response 就是 ApiResponse 本体，message 不在 data 下
  const apiMessage = textMessage(err.response?.message);
  if (apiMessage) return apiMessage;

  const ownMessage = textMessage(err.message);
  if (ownMessage && !/^Request failed with status code \d+$/i.test(ownMessage)) return ownMessage;
  return fallback;
}

function textMessage(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 拉取当前用户的全部租户成员关系 */
export async function fetchTenantMemberships(): Promise<TenantMembershipResult> {
  const response = await getApi().client.get('/Auth/Tenants');
  const body = response?.data as { code?: number; message?: string; data?: unknown } | undefined;
  if (body?.code && body.code !== 0) throw new Error(body.message || tx('资料加载失败'));
  if (!body || body.data === undefined || body.data === null) throw new Error(tx('资料加载失败'));
  return normalizeTenantMembershipResult(body.data);
}

/**
 * 切换租户。0=管理后台（仅系统管理员），>0=后端允许的租户。
 *
 * 后端 `SwitchTenant(Int32 tenantId)` 的简单参数由 ASP.NET Core 从查询字符串绑定；
 * 已安装共享包 0.2.0 的 `user.switchTenant` 发送 JSON body，服务端会按默认值 0 处理。
 * 因此这里复用通用认证请求，显式以 query 传递 tenantId。
 *
 * 成功后同步本地租户码：切换到租户写入其 Code，返回管理后台或缺少 Code 时清空，
 * 避免旧 `X-Tenant` 头继续优先于新 Cookie。
 */
export async function switchTenant(tenantId: number, tenantCode?: string): Promise<void> {
  const response = await getApi().client.post('/Auth/SwitchTenant', undefined, { params: { tenantId } });
  const body = response?.data as { code?: number; message?: string } | undefined;
  if (body?.code && body.code !== 0) throw new Error(body.message || tx('切换失败'));

  saveTenant(tenantId > 0 ? String(tenantCode ?? '').trim() : '');
}