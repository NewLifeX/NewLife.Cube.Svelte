/**
 * 按用途判定列表页排版（SPA-66r）。
 *
 * 面向审计的日志/记录页不做「千篇一律的增删改查」：
 * - 成功/失败结论列固定插到操作列之前（表格最末列），用醒目徽章而不是普通文本；
 * - 详细信息列给足宽度，不因列多被挤成省略号；
 * - 时间列保持紧凑，便于按时间顺序扫读。
 *
 * 实体判断用 `/meta` 的原始实体名（`meta.entity.name`，如 `Log`），
 * 不能传本地化显示名（中文界面下是「审计日志」，永远匹配不到）；路由名仅作兜底。
 */

/** 用途 */
export type PagePurpose = 'audit' | 'default';

/** 审计页实体名（小写）；也用于识别 `XxxLog`（如 `ActionLog`、`VisitLog`） */
const AUDIT_ENTITIES = ['log', 'actionlog', 'visitlog', 'loginlog', 'oauthlog', 'audit', 'auditlog', 'record'];

/** 结论列候选字段名（小写）。只认语义明确的成功/失败列，不认 status/state 这类通用状态列 */
const CONCLUSION_FIELDS = ['success', 'result', 'kind'];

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
 * @param identity 实体名（`/meta` 的原始 `entity.name`）与路由
 * @returns `audit`（审计场景）或 `default`
 */
export function detectPagePurpose(identity: PageIdentity): PagePurpose {
  const name = String(identity.entity ?? '').trim().toLowerCase();
  if (name && AUDIT_ENTITIES.includes(name)) return 'audit';
  // 实体名未命中时，路由最后一段兜底（本地化显示名不参与判断）
  const routeName = routeEntity(identity.route).toLowerCase();
  return routeName && AUDIT_ENTITIES.includes(routeName) ? 'audit' : 'default';
}

/** 字段名（小写） */
function nameOf(field: { name?: string } | null | undefined): string {
  return String(field?.name ?? '').toLowerCase();
}

/**
 * 是否结论列（成功/失败）。
 *
 * 仅在审计页生效：候选名收敛为 `success/result/kind`（含以 Success/Result 结尾的写法），
 * 不认 `status/state` 这类通用状态列，避免把「状态」误当结论。
 *
 * @param field 列表字段
 * @param auditMode 是否审计页；默认 false（非审计页不标记结论列）
 * @returns 命中结论列时为 true
 */
export function isConclusionField(
  field: { name?: string; typeName?: string } | null | undefined,
  auditMode = false,
): boolean {
  if (!auditMode) return false;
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
 * 审计页列序：结论列移到末尾（表格里紧跟操作列之前），其余列保持后端顺序。
 *
 * 后端真实顺序是 `Remark(320-640) / … / Success / Action / CreateTime / TraceId`，
 * 结论不能追加在详情之后而丢掉「先看结论」；这里把它放到最后一列，模板中操作列紧跟其后。
 * 存在 `fixed` 列时不重排：sticky 偏移按列序累加，重排会让固定列错位。
 *
 * @param fields 列表字段
 * @returns 重排后的字段数组（不修改入参）；存在固定列时原样返回
 */
export function sortAuditColumns<T extends { name?: string; fixed?: unknown }>(fields: T[]): T[] {
  const list = [...(fields ?? [])];
  if (list.some((field) => field?.fixed === 'left' || field?.fixed === 'right')) return list;
  const conclusions = list.filter((field) => isConclusionField(field as never, true));
  if (!conclusions.length) return list;
  const rest = list.filter((field) => !conclusions.includes(field));
  return [...rest, ...conclusions];
}

/**
 * 审计页列宽：结论列紧凑居中，详细信息列交给自适应。
 *
 * @param field 列表字段
 * @returns CSS 宽度字符串；非审计结论列返回 undefined 交给既有规则
 */
export function auditColumnWidth(
  field: { name?: string; length?: number; itemType?: string } | null | undefined,
  auditMode = true,
): string | undefined {
  if (isConclusionField(field as never, auditMode)) return '96px';
  return undefined;
}
