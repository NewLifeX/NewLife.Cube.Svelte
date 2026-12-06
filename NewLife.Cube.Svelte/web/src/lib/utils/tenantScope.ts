/**
 * 列表页租户筛选上下文。
 *
 * 租户列表成员入口 `/Admin/TenantUser?tenantId={Id}` 由 URL 固定租户，页面内所有列表、
 * 详情、导出与批处理请求都必须携带同一个 tenantId。租户切换（同路由换 query）或离页后，
 * 旧请求不能继续写入当前页面，危险确认也不能转发到新租户。
 *
 * 这里只做请求作用域与代数校验，不承担权限判断；真实权限仍由后端校验。
 */

/** 租户参数名，URL 与请求参数统一使用小写 tenantId */
export const TENANT_ID_PARAM = 'tenantId';

const TENANT_ID_PARAM_LOWER = TENANT_ID_PARAM.toLowerCase();

/** 仅租户成员列表路由启用路由租户作用域；后端路由大小写不敏感 */
export const TENANT_USER_ROUTE = '/Admin/TenantUser';

/** 判断是否为租户成员列表路由（大小写不敏感，忽略查询串与末尾斜杠） */
export function isTenantUserRoute(route: string): boolean {
  const raw = String(route ?? '').split('?')[0].replace(/\/+$/, '');
  const path = raw.startsWith('/') ? raw : `/${raw}`;
  return path.toLowerCase() === TENANT_USER_ROUTE.toLowerCase();
}

/** 带代数的租户作用域快照 */
export interface TenantScopeToken {
  /** 当前路由，例如 /Admin/TenantUser */
  route: string;
  /** URL 上的租户编号；0 表示没有租户上下文 */
  tenantId: number;
  /** 作用域代数：每次进入路由/切换租户/离页都会递增 */
  generation: number;
}

/** 批处理执行结果 */
export type ScopedBatchStatus = 'completed' | 'stale';

/** 把外部输入归一化为正整数租户编号；非法值统一为 0 */
export function normalizeTenantId(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const id = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

/**
 * 从 URL 读取 tenantId。
 *
 * @param url 页面 URL 或完整地址字符串
 * @returns 正整数租户编号；缺失或非法时为 0
 */
export function readTenantId(
  url: string | { searchParams: { get(name: string): string | null } } | null | undefined,
): number {
  if (!url) return 0;
  try {
    const parsed = typeof url === 'string' ? new URL(url, 'http://localhost') : url;
    return normalizeTenantId(parsed.searchParams.get(TENANT_ID_PARAM));
  } catch {
    return 0;
  }
}

/** 当前作用域的租户参数；没有租户上下文时返回空对象 */
export function tenantParams(token: TenantScopeToken): Record<string, unknown> {
  return token.tenantId > 0 ? { [TENANT_ID_PARAM]: token.tenantId } : {};
}

/**
 * 把租户编号合并进请求参数，不修改入参。
 *
 * 参数中任何大小写形式的 tenantId 都会被当前作用域覆盖，避免搜索表单或旧 URL
 * 把请求带到另一个租户。
 *
 * @param params 原有请求参数
 * @param tenantId 当前租户编号
 * @returns 新的请求参数
 */
export function withTenantId(params: Record<string, unknown> | null | undefined, tenantId: number): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(params ?? {}) };
  for (const key of Object.keys(next)) {
    if (key.toLowerCase() === TENANT_ID_PARAM_LOWER) delete next[key];
  }
  const id = normalizeTenantId(tenantId);
  if (id > 0) next[TENANT_ID_PARAM] = id;
  return next;
}

/** 把作用域快照的租户编号合并进请求参数；没有租户上下文时原样返回，避免影响其他路由的 TenantId 搜索 */
export function withTenantScope(params: Record<string, unknown> | null | undefined, token: TenantScopeToken): Record<string, unknown> {
  if (token.tenantId <= 0) return { ...(params ?? {}) };
  return withTenantId(params, token.tenantId);
}

/**
 * 租户作用域代数守卫。
 *
 * 页面进入路由、同路由切换租户、A→B→A 以及离页时都调用 {@link enter} / {@link invalidate}
 * 递增代数。异步请求与危险确认在发起和回写前用 {@link isCurrent} 校验快照，
 * 旧代数的响应/操作会被丢弃，不会影响当前租户。
 */
export class TenantScope {
  private currentRoute = '';
  private currentTenantId = 0;
  private currentGeneration = 0;

  /** 当前租户编号 */
  get tenantId(): number {
    return this.currentTenantId;
  }

  /** 当前代数 */
  get generation(): number {
    return this.currentGeneration;
  }

  /** 进入路由或切换租户：递增代数并返回新快照 */
  enter(route: string, tenantId: number): TenantScopeToken {
    this.currentRoute = route;
    this.currentTenantId = normalizeTenantId(tenantId);
    this.currentGeneration++;
    return this.snapshot();
  }

  /** 离开页面或需要作废全部在途操作时递增代数 */
  invalidate(): void {
    this.currentGeneration++;
  }

  /** 读取当前作用域快照 */
  snapshot(): TenantScopeToken {
    return {
      route: this.currentRoute,
      tenantId: this.currentTenantId,
      generation: this.currentGeneration,
    };
  }

  /** 快照是否仍属于当前路由、租户与代数 */
  isCurrent(token: TenantScopeToken): boolean {
    return (
      token.generation === this.currentGeneration &&
      token.tenantId === this.currentTenantId &&
      token.route === this.currentRoute
    );
  }
}

/**
 * 按批执行带作用域校验的请求。
 *
 * 每批请求发起前都重新校验作用域；切换租户后立即停止，避免把剩余批次转发到新租户。
 *
 * @param scope 作用域守卫
 * @param token 创建批次时的作用域快照
 * @param items 待处理项
 * @param batchSize 单批数量，必须为正数
 * @param send 单批发送函数
 * @returns completed 表示全部批次完成；stale 表示中途作用域失效
 */
export async function runScopedBatches<T>(
  scope: TenantScope,
  token: TenantScopeToken,
  items: readonly T[],
  batchSize: number,
  send: (batch: T[], token: TenantScopeToken) => Promise<void>,
): Promise<ScopedBatchStatus> {
  if (batchSize <= 0) throw new RangeError('batchSize must be positive');
  if (!scope.isCurrent(token)) return 'stale';
  for (let index = 0; index < items.length; index += batchSize) {
    if (!scope.isCurrent(token)) return 'stale';
    await send(items.slice(index, index + batchSize), token);
  }
  return 'completed';
}