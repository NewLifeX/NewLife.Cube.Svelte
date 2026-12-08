/**
 * 关联字段远程模糊选择（SPA-20r）。
 *
 * 后端 `/meta.search` 对映射字段（`mapField` + `mapProvider`）下发关联表信息：
 * 关联表不超过 `MaxDropDownList` 时同时下发 `dataSource`（渲染下拉），超过时只给 `mapProvider`。
 * 后者由本模块驱动远程模糊搜索：
 * - 用户实体走 `/Cube/UserSearch?key=`；
 * - 其它实体走 `/api/{entity}?q=`，取前 20 条，显示 `mapProvider.display`。
 *
 * 字段元数据可能给 PascalCase 或 camelCase（`MapProvider` / `mapProvider`、`Display` / `display`），
 * 读取一律容错。
 */
import type { DataField } from '@newlifex/cube';

/** 关联表信息（后端 DataField.MapProvider 的 JSON 形态） */
export interface MapProviderMeta {
  /** 实体名，如 User / Tenant / Department */
  entity: string;
  /** 关联键字段名，缺省 Id */
  key: string;
  /** 关联表主显示字段名 */
  display: string;
  /** 关联表名，用于兜底接口地址 */
  table?: string;
}

/** 远程候选行 */
export interface MapOption {
  /** 提交给后端的关联键（数值键保持数字，与后端反序列化一致） */
  value: number | string;
  /** 下拉显示文本 */
  label: string;
}

/** 远程搜索返回条数上限 */
export const MAP_SEARCH_LIMIT = 20;

/** 大小写不敏感取属性；也接受同一对象上仅大小写不同的写法 */
function pick(source: Record<string, unknown>, name: string): unknown {
  if (name in source) return source[name];
  const lower = name.toLowerCase();
  const key = Object.keys(source).find((item) => item.toLowerCase() === lower);
  return key === undefined ? undefined : source[key];
}

/** 空值转 undefined，其余去空格转字符串 */
function toText(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = String(value).trim();
  return text ? text : undefined;
}

/**
 * 读取字段的关联表信息。
 *
 * @param field 字段元数据（PascalCase / camelCase 均可）
 * @returns 关联表信息；没有 `mapProvider` 或缺少实体名时返回 null
 */
export function readMapProvider(field: DataField | null | undefined): MapProviderMeta | null {
  if (!field || typeof field !== 'object') return null;
  const raw = pick(field as unknown as Record<string, unknown>, 'mapProvider');
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const entity = toText(pick(source, 'entity'));
  if (!entity) return null;
  return {
    entity,
    key: toText(pick(source, 'key')) || 'Id',
    display: toText(pick(source, 'display')) || 'Name',
    table: toText(pick(source, 'table')),
  };
}

/** 是否为用户实体（走 /Cube/UserSearch） */
export function isUserProvider(provider: MapProviderMeta | null | undefined): boolean {
  return (provider?.entity ?? '').trim().toLowerCase() === 'user';
}

/**
 * 实体所属区域：`{ entity, area }`。
 *
 * 后端 `/meta.mapProvider` 只下发实体名，不含区域。实测（主仓后端 7116）：
 * `/api/Admin/{Department|Role|User|Tenant}` → 200，`/api/Cube/Area` → 200，
 * `/api/Admin/Area` → 404，`/api/{area}/{entity}/Index` → 500「要查看的数据[Index]不存在」。
 * 即列表路由是 `/api/{area}/{entity}`（不带 `/Index`），区域不能一律硬编码 `Admin`。
 *
 * 这里只收录**已实测**的非 Admin 区域实体；未收录的实体沿用 Admin（绝大多数会员/租户实体在此）。
 * 若某实体在其它区域，远程搜索会 404，由调用方按 {@link mapSearchUnavailableKey} 提示并降级。
 */
const ENTITY_AREAS: Record<string, string> = {
  // Cube 区域的系统实体
  area: 'Cube',
  cronjob: 'Cube',
};

/**
 * 构造关联表列表接口地址。
 *
 * 实测约束：用 `key` 作关键字参数（`q` 只有 User/Area 识别，Department/Role/Tenant 传 `q`
 * 一律 0 行且不报错，会造成静默空列表）。
 *
 * @param provider 关联表信息
 * @returns 形如 `/api/Admin/Tenant`、`/api/Cube/Area`
 */
export function mapSearchUrl(provider: MapProviderMeta): string {
  const entity = (provider.entity ?? '').trim();
  const area = ENTITY_AREAS[entity.toLowerCase()] ?? 'Admin';
  return `/api/${area}/${encodeURIComponent(entity)}`;
}

/**
 * 关联实体所属区域（供测试与排障使用）。
 *
 * @param provider 关联表信息
 * @returns 区域名，如 `Admin` / `Cube`
 */
export function mapSearchArea(provider: MapProviderMeta): string {
  const entity = (provider.entity ?? '').trim();
  return ENTITY_AREAS[entity.toLowerCase()] ?? 'Admin';
}

/**
 * 远程搜索所需请求参数。
 *
 * **`key` 才是通用关键字参数**（与 `/Cube/UserSearch?key=` 口径一致），对所有实体生效；
 * `q` 仅 User/Area 识别，Department/Role/Tenant 传 `q` 会静默返回 0 行。
 * 因此统一发 `key`，同时附带 `q` 兜底个别只认 `q` 的实体（多余参数被后端忽略）。
 *
 * @param provider 关联表信息
 * @param keyword 关键字（可为空，表示取默认前若干条）
 * @returns 请求参数
 */
export function mapSearchParams(provider: MapProviderMeta, keyword: string): Record<string, unknown> {
  void provider;
  const text = (keyword ?? '').trim();
  const params: Record<string, unknown> = { pageSize: MAP_SEARCH_LIMIT };
  if (text) {
    // 统一发 key（通用关键字参数）；q 一并带上兜底个别只认 q 的实体，多余参数被后端忽略。
    // 用户实体（/cube/UserSearch）同口径用 key。
    params.key = text;
    params.q = text;
  }
  return params;
}

/**
 * 远程搜索失败（如实体不在 Admin 区域而 404）时的提示词条键。
 *
 * @returns 词条键，页面用 `$t()` 渲染
 */
export function mapSearchUnavailableKey(): string {
  return '关联表不支持远程搜索，请改用其它筛选条件';
}

/** 关联键归一：整型键以数字提交，避免后端反序列化失败 */
export function normalizeMapKey(value: unknown): number | string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = String(value).trim();
  if (!text) return undefined;
  if (/^-?\d+$/.test(text)) {
    const num = Number(text);
    return Number.isSafeInteger(num) ? num : text;
  }
  return text;
}

/**
 * 关联表行 → 下拉选项。
 *
 * @param provider 关联表信息
 * @param row 关联表行（大小写不敏感）
 * @returns 选项；缺少关联键时返回 null
 */
export function toMapOption(provider: MapProviderMeta, row: unknown): MapOption | null {
  if (!row || typeof row !== 'object') return null;
  const source = row as Record<string, unknown>;
  const rawKey = pick(source, provider.key) ?? pick(source, 'Id') ?? pick(source, 'id');
  const value = normalizeMapKey(rawKey);
  if (value === undefined) return null;
  const label =
    toText(pick(source, provider.display)) ||
    toText(pick(source, 'displayName')) ||
    toText(pick(source, 'name')) ||
    toText(pick(source, 'Name')) ||
    String(value);
  return { value, label };
}

/**
 * 从搜索响应中提取关联行，兼容响应信封（`{ data: [] }`）与裸数组。
 *
 * @param payload axios 响应体
 * @returns 关联表行数组
 */
export function extractMapRows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const data = (payload as { data?: unknown } | null | undefined)?.data;
  if (Array.isArray(data)) return data;
  const nested = (data as { data?: unknown } | null | undefined)?.data;
  return Array.isArray(nested) ? nested : [];
}

/**
 * 归一远程搜索结果：截断到 {@link MAP_SEARCH_LIMIT} 条，并保留当前已选值。
 *
 * @param provider 关联表信息
 * @param payload 搜索响应体
 * @param selected 当前已选值
 * @returns 下拉选项；已选值不在结果里时置顶补回，避免回显退化成编号
 */
export function normalizeMapOptions(
  provider: MapProviderMeta,
  payload: unknown,
  selected?: number | string | null,
): MapOption[] {
  const list = extractMapRows(payload)
    .map((row) => toMapOption(provider, row))
    .filter((item): item is MapOption => item !== null)
    .slice(0, MAP_SEARCH_LIMIT);

  const current = normalizeMapKey(selected);
  if (current !== undefined && !list.some((item) => String(item.value) === String(current))) {
    list.unshift({ value: current, label: `#${current}` });
  }
  return list;
}
