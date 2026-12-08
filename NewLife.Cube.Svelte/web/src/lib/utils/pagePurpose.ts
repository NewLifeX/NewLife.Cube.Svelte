/**
 * 按用途判定列表页排版（SPA-66r）。
 *
 * 面向审计的日志/记录页不做「千篇一律的增删改查」：
 * - 成功/失败结论列固定在操作列之前，用醒目徽章而不是普通文本；
 * - 详细信息列给足宽度，不因列多被挤成省略号；
 * - 时间列保持紧凑，便于按时间顺序扫读。
 *
 * 判定只看实体名与字段语义（大小写不敏感），未命中的页面按普通列表排版。
 */

/** 用途 */
export type PagePurpose = 'audit' | 'default';

/** 审计页实体名（小写） */
const AUDIT_ENTITIES = ['log', 'actionlog', 'visitlog', 'loginlog', 'oauthlog', 'audit', 'auditlog', 'record'];

/** 结论列候选字段名（小写） */
const CONCLUSION_FIELDS = ['success', 'result', 'status', 'conclusion', 'state'];

/** 详细信息列候选字段名（小写） */
const DETAIL_FIELDS = [
  'remark',
  'message',
  'description',
  'detail',
  'detailsmessage',
  'error',
  'exception',
  'content',
  'parameters',
  'url',
  'title',
];

/** 页面判定所需的最小实体信息 */
export interface PageIdentity {
  /** 实体类型名，如 Log / ActionLog */
  entity?: string | null;
  /** 路由路径，如 /Admin/Log */
  route?: string | null;
}

/** 取路由最后一段作为实体名兜底 */
function routeEntity(route: string | null | undefined): string {
  const text = String(route ?? '').split('?')[0].replace(/\/+$/, '');
  const parts = text.split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

/**
 * 判定页面用途。
 *
 * @param identity 实体名与路由
 * @returns `audit`（审计场景）或 `default`
 */
export function detectPagePurpose(identity: PageIdentity): PagePurpose {
  const name = String(identity.entity ?? '').trim().toLowerCase() || routeEntity(identity.route).toLowerCase();
  if (!name) return 'default';
  return AUDIT_ENTITIES.includes(name) ? 'audit' : 'default';
}

/** 字段名（小写） */
function nameOf(field: { name?: string } | null | undefined): string {
  return String(field?.name ?? '').toLowerCase();
}

/**
 * 是否结论列（成功/失败）。
 *
 * @param field 列表字段
 * @returns 命中结论列候选名时为 true
 */
export function isConclusionField(field: { name?: string; typeName?: string } | null | undefined): boolean {
  const name = nameOf(field);
  if (!name) return false;
  if (CONCLUSION_FIELDS.includes(name)) return true;
  return name.endsWith('success') || name.endsWith('result');
}

/**
 * 是否详细信息列（需要给足宽度）。
 *
 * @param field 列表字段
 * @returns 命中详情列候选名或长文本时为 true
 */
export function isDetailField(field: { name?: string; length?: number; itemType?: string } | null | undefined): boolean {
  const name = nameOf(field);
  if (!name) return false;
  const itemType = String(field?.itemType ?? '').toLowerCase();
  if (['html', 'markdown', 'json', 'textarea', 'code', 'richtext'].includes(itemType)) return true;
  if ((field?.length ?? 0) >= 300) return true;
  return DETAIL_FIELDS.includes(name);
}

/**
 * 审计页列序：把结论列提到操作列之前，其余列保持后端顺序。
 *
 * @param fields 列表字段
 * @returns 重排后的字段数组（不修改入参）
 */
export function sortAuditColumns<T extends { name?: string }>(fields: T[]): T[] {
  const list = [...(fields ?? [])];
  const conclusions = list.filter((field) => isConclusionField(field as never));
  if (!conclusions.length) return list;
  const rest = list.filter((field) => !conclusions.includes(field));
  return [...rest, ...conclusions];
}

/**
 * 审计页列宽：结论列紧凑居中，详细信息列交给自适应。
 *
 * @param field 列表字段
 * @returns CSS 宽度字符串；普通列返回 undefined 交给既有规则
 */
export function auditColumnWidth(field: { name?: string; length?: number; itemType?: string } | null | undefined): string | undefined {
  if (isConclusionField(field as never)) return '96px';
  return undefined;
}
