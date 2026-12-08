/**
 * 租户成员管理（SPA-63r）：数据归一与接口访问。
 *
 * 页面对应后端 `TenantUserController`：
 * - 列表 `GET /Admin/TenantUser?tenantId=&pageIndex=&pageSize=`（租户由 URL 固定）；
 * - 加入 `POST /Admin/TenantUser/AddMember?tenantId=&userId=&roleIds=`；
 * - 启停 `POST /Admin/TenantUser/ToggleMember?id=&enable=`；
 * - 移除 `POST /Admin/TenantUser/RemoveMember?id=`。
 *
 * 页面路径 `/admin/tenantuser/manage`，支持从租户列表带 `tenantId` 直接进入。
 *
 * 后端在管理后台模式下要求显式 `tenantId`；`tenantMode` 为租户模式时以当前租户为准。
 */
import { getApi } from '#lib/api.ts';
import { normalizeTenantId, readTenantId } from './tenantScope.ts';

/** 成员行 */
export interface TenantMember {
  /** 关系编号（启停/移除用它） */
  id: number;
  /** 用户编号（保护规则用它） */
  userId: number;
  /** 用户显示名 */
  userName: string;
  /** 角色名 */
  roleNames: string;
  /** 是否启用 */
  enable: boolean;
  /** 加入时间 */
  joinTime: string;
}

/** 页面入口路径 */
export const TENANT_MEMBER_ROUTE = '/admin/tenantuser/manage';

/** 大小写不敏感取属性 */
function pick(source: Record<string, unknown> | null | undefined, name: string): unknown {
  if (!source) return undefined;
  if (name in source) return source[name];
  const lower = name.toLowerCase();
  const key = Object.keys(source).find((item) => item.toLowerCase() === lower);
  return key === undefined ? undefined : source[key];
}

/** 宽松布尔 */
function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === 'true';
}

/** 宽松数字 */
function toNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

/** 空值转空串 */
function toText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

/** 后端时间 0001-01-01 显示为占位符 */
export function formatMemberTime(value: unknown): string {
  const text = toText(value).trim();
  if (!text || text.startsWith('0001-01-01')) return '-';
  return text.replace('T', ' ');
}

/**
 * 成员行归一。
 *
 * @param row 后端列表项
 * @returns 成员；缺少关系编号时返回 null
 */
export function toTenantMember(row: unknown): TenantMember | null {
  if (!row || typeof row !== 'object') return null;
  const source = row as Record<string, unknown>;
  const id = toNumber(pick(source, 'id'));
  if (id <= 0) return null;
  return {
    id,
    userId: toNumber(pick(source, 'userId')),
    userName: toText(pick(source, 'userName') ?? pick(source, 'name')),
    roleNames: toText(pick(source, 'roleNames')),
    enable: toBoolean(pick(source, 'enable')),
    joinTime: formatMemberTime(pick(source, 'createTime') ?? pick(source, 'joinTime')),
  };
}

/**
 * 从 URL 读取成员页的租户编号。
 *
 * @param url 页面 URL 或 query 参数表
 * @returns 租户编号；缺失或非法时为 0
 */
export function readMemberTenantId(url: string | URL | { searchParams: { get(name: string): string | null } } | null | undefined): number {
  return readTenantId(url as never);
}

/**
 * 租户列表行的成员管理入口地址。
 *
 * @param tenantId 租户编号
 * @returns `/admin/tenantuser/manage?tenantId=…`；非法编号返回空串
 */
export function buildMemberEntryUrl(tenantId: unknown): string {
  const id = normalizeTenantId(tenantId);
  return id > 0 ? `${TENANT_MEMBER_ROUTE}?tenantId=${id}` : '';
}

/**
 * 拉取租户成员（自动翻页，最多 50 页）。
 *
 * 后端列表接口仍分页，只取第一页会把成员当成全部。
 *
 * @param tenantId 租户编号；0 表示由后端按当前租户模式推断
 * @param pageSize 每页条数
 * @returns 成员列表
 */
export async function fetchTenantMembers(tenantId: number, pageSize = 200): Promise<TenantMember[]> {
  const id = normalizeTenantId(tenantId);
  const rows: Record<string, unknown>[] = [];
  for (let pageIndex = 1; pageIndex <= 50; pageIndex++) {
    const params: Record<string, unknown> = { pageIndex, pageSize };
    if (id > 0) params.tenantId = id;
    const res = await getApi().page.getList('/Admin/TenantUser', params);
    const chunk = Array.isArray(res?.data) ? (res.data as Record<string, unknown>[]) : [];
    rows.push(...chunk);
    const total = Number((res as { page?: { totalCount?: number } } | undefined)?.page?.totalCount ?? 0);
    if (chunk.length < pageSize) break;
    if (total > 0 && rows.length >= total) break;
  }
  return rows.map(toTenantMember).filter((item): item is TenantMember => item !== null);
}

/**
 * 加入成员：一次写入用户与租户角色。
 *
 * @param tenantId 租户编号
 * @param userId 用户编号
 * @param roleIds 角色编号列表
 */
export async function addTenantMember(tenantId: number, userId: number, roleIds: number[] = []): Promise<void> {
  if (!userId) throw new Error('invalid userId');
  const id = normalizeTenantId(tenantId);
  // 租户模式后端以当前租户为准，tenantId 可变通为 0；管理后台模式必须给出租户
  if (id <= 0 && tenantId !== 0) throw new Error('invalid tenantId');
  await getApi().client.post('/Admin/TenantUser/AddMember', undefined, {
    params: { tenantId: id, userId, roleIds: roleIds.join(',') },
  });
}

/**
 * 启用或停用成员。
 *
 * @param id 关系编号
 * @param enable 目标状态
 */
export async function toggleTenantMember(id: number, enable: boolean): Promise<void> {
  await getApi().client.post('/Admin/TenantUser/ToggleMember', undefined, { params: { id, enable } });
}

/**
 * 移除成员。
 *
 * @param id 关系编号
 */
export async function removeTenantMember(id: number): Promise<void> {
  await getApi().client.post('/Admin/TenantUser/RemoveMember', undefined, { params: { id } });
}

/**
 * 成员保护规则：租户管理员与本人关系不得被移除。
 *
 * @param row 成员
 * @param managerId 租户管理员用户编号
 * @param selfId 当前登录用户编号
 * @returns 'admin' / 'self' / null
 */
export function memberGuard(row: TenantMember, managerId: number, selfId: number): 'admin' | 'self' | null {
  if (managerId > 0 && row.userId === managerId) return 'admin';
  if (selfId > 0 && row.userId === selfId) return 'self';
  return null;
}
