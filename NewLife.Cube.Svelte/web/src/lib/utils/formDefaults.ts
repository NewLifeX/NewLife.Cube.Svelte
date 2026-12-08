/**
 * 新增表单查询参数预填（SPA-63r）。
 *
 * 从一个页面带上下文跳到另一页的新增表单是常见链路：租户列表「成员管理」带 `tenantId`、
 * 部门树带上级编号、实体详情带父级外键等。约定：
 * - 只对新增表单、且只对表单里真实存在的字段生效；
 * - 参数名与字段名或映射键大小写不敏感匹配；
 * - 重复参数（数组）取第一个，空串忽略；
 * - 不覆盖已有值（编辑回填优先）。
 */
import type { DataField } from '@newlifex/cube';

/** 最小“查询参数表”形状，兼容 `URLSearchParams` 与 `$app/state` 的 `page.url` */
export interface QueryDefaultsSource {
  searchParams?: { entries(): IterableIterator<[string, string]> } | null;
  [key: string]: unknown;
}

/** 把查询串/URL 归一为普通键值表（重复键取第一次出现） */
function toQueryMap(source: string | URL | QueryDefaultsSource | null | undefined): Record<string, string> {
  if (!source) return {};
  if (typeof source === 'string' || source instanceof URL) {
    const url = typeof source === 'string' ? new URL(source, 'http://localhost') : source;
    const out: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      if (!(key in out)) out[key] = value;
    });
    return out;
  }
  if (source.searchParams) {
    const out: Record<string, string> = {};
    for (const [key, value] of source.searchParams.entries()) {
      if (!(key in out)) out[key] = value;
    }
    return out;
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      const first = value[0];
      if (first !== undefined && first !== null && first !== '') out[key] = String(first);
      continue;
    }
    if (value === '') continue;
    out[key] = String(value);
  }
  return out;
}

/** 字段的候选键：本身名字与映射键 */
function fieldKeys(field: DataField): string[] {
  const keys = new Set<string>();
  if (field.name) keys.add(field.name);
  if (field.mapField) keys.add(field.mapField);
  return [...keys];
}

/**
 * 生成新增表单预填值。
 *
 * @param fields 新增表单字段
 * @param query 查询参数（URLSearchParams / page.url / 纯对象均可）
 * @param model 已有表单模型（已有值的字段不覆盖）
 * @returns 需要写入表单的键值对；没有可预填项时返回空对象
 */
export function applyQueryDefaults(
  fields: DataField[],
  query: string | URL | QueryDefaultsSource | null | undefined,
  model: Record<string, unknown> = {},
): Record<string, string> {
  const map = toQueryMap(query);
  if (!Object.keys(map).length) return {};

  const lowerMap = new Map(Object.entries(map).map(([key, value]) => [key.toLowerCase(), value]));
  const patch: Record<string, string> = {};
  for (const field of fields ?? []) {
    // 主键与只读字段不接受外部预填
    if (!field || field.primaryKey || field.readOnly) continue;
    const target = field.mapField || field.name;
    if (target in model) {
      const current = model[target];
      if (current !== null && current !== undefined && String(current).trim() !== '') continue;
    }
    for (const key of fieldKeys(field)) {
      const value = lowerMap.get(key.toLowerCase());
      if (value === undefined || String(value).trim() === '') continue;
      patch[target] = String(value).trim();
      break;
    }
  }
  return patch;
}

/**
 * 成员页新增表单的顶行预填（SPA-63r）。
 *
 * 成员页使用自有的加入行（用户 + 角色 + 加入按钮），不走实体新增表单，
 * 但同样要带上路由里的 `tenantId`：从租户列表「成员管理」进入时直接落到该租户，
 * 顶部 tab 无参数进入时为空并由页面给出提示。
 *
 * @param query 查询参数（URLSearchParams / page.url / 纯对象均可）
 * @returns `{ tenantId }`；无有效租户编号时 tenantId 为 0
 */
export function memberFormDefaults(query: string | URL | QueryDefaultsSource | null | undefined): { tenantId: number } {
  const map = toQueryMap(query);
  const raw = map.tenantId ?? map.tenantid ?? map.TenantId ?? '';
  const id = Number(String(raw).trim());
  return { tenantId: Number.isSafeInteger(id) && id > 0 ? id : 0 };
}
