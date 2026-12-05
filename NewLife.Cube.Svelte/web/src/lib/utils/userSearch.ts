/**
 * 用户模糊搜索选项归一。
 *
 * 后端 `/Cube/UserSearch?key=` 返回 `{ code, message, data: [{ Id, Code, Name, DisplayName }] }`；
 * 这里只负责把常见大小写字段统一成下拉选项，提交时使用用户编号。
 */

/** 用户搜索选项 */
export interface UserSearchOption {
  /** 用户编号 */
  value: number;
  /** 下拉主文本（优先昵称/显示名） */
  name: string;
  /** 用户代码 */
  code: string;
  /** 下拉完整文本：有代码时附在名称后，便于区分同名 */
  label: string;
}

/** 用户编号归一：只接受正整数 */
export function normalizeUserId(value: unknown): number | undefined {
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? Math.trunc(id) : undefined;
}

/**
 * 用户行 → 下拉选项。
 *
 * @param row 后端返回的用户行
 * @returns 选项；缺少有效编号时返回 null
 */
export function toUserSearchOption(row: Record<string, unknown>): UserSearchOption | null {
  const id = normalizeUserId(row.id ?? row.Id ?? row.userId ?? row.UserId);
  if (!id) return null;

  const code = String(row.code ?? row.Code ?? '').trim();
  const displayName = String(row.displayName ?? row.DisplayName ?? '').trim();
  const name = displayName || String(row.name ?? row.Name ?? '').trim() || code;
  const label = name && code && name !== code ? `${name}（${code}）` : name || code || `#${id}`;
  return { value: id, name, code, label };
}

/**
 * 从 `/Cube/UserSearch` 响应中提取用户行，兼容响应信封与裸数组。
 *
 * @param payload axios 响应的 data
 * @returns 用户行数组
 */
export function extractUserSearchRows(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  const data = (payload as { data?: unknown } | null | undefined)?.data;
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}
