/**
 * 搜索参数构建与控件判定。
 *
 * 判定顺序与共享包一致：`lovCode` / `dataSource` → 布尔 / 枚举 / Map → CLR 类型。
 * 有数据源的整型字段必须渲染下拉，不能落成数值区间。
 * 区间控件支持共享包预设的 `kind=range`，也兼容后端常见的 `dtStart/dtEnd`、`Start/End`、`Min/Max` 成对字段。
 *
 * SPA-20r：外键搜索项不得退化成数字区间——
 * 有 `dataSource` 走下拉；有 `mapProvider` 但无数据源时走远程模糊搜索（`map`）；
 * 无数据源、无映射的纯数值列直接不渲染（`hidden`）。
 */
import type { DataField } from '@newlifex/cube';
import { resolveWidget } from '@newlifex/cube';
import { tx } from './i18n.ts';
import { readMapProvider } from './mapProvider.ts';

/** 搜索控件类型；`hidden` 表示该查询项按约定不渲染 */
export type SearchControl =
  | 'keyword'
  | 'text'
  | 'number'
  | 'numberRange'
  | 'date'
  | 'dateRange'
  | 'bool'
  | 'select'
  | 'multi'
  | 'user'
  | 'area'
  | 'lov'
  | 'lovMulti'
  | 'map'
  | 'hidden';

/** 数值类型名（小写），与表单提交归一化同口径 */
const NUMERIC_TYPES = new Set([
  'int16',
  'int32',
  'int64',
  'uint16',
  'uint32',
  'uint64',
  'byte',
  'sbyte',
  'single',
  'double',
  'decimal',
  'float',
]);

/** 是否关键字字段 */
export function isKeywordField(field: DataField): boolean {
  const name = (field.name ?? '').toLowerCase();
  return field.kind === 'keyword' || name === 'q' || name === 'keyword';
}

/** 是否大基数关联用户字段（远程模糊选择） */
export function isUserField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'user';
}

/** 字段是否带可选数据源 */
export function hasDataSource(field: DataField): boolean {
  return !!field.dataSource && Object.keys(field.dataSource).length > 0;
}

/** 是否多选字段 */
export function isMultipleField(field: DataField): boolean {
  const widget = resolveWidget(field).widget;
  return widget === 'lovMulti' || widget === 'checkbox' || !!field.multiple;
}

const RANGE_PAIRS: Array<[RegExp, (stem: string) => string]> = [
  [/(.*)Start$/i, (stem) => `${stem}End`],
  [/(.*)From$/i, (stem) => `${stem}To`],
  [/(.*)Begin$/i, (stem) => `${stem}Finish`],
  [/(.*)Min$/i, (stem) => `${stem}Max`],
];

/**
 * 查找区间字段的结束参数名。
 *
 * @param field 起始字段
 * @param fields 全部搜索字段
 * @returns 结束字段名；非区间返回 undefined
 */
export function findRangeEnd(field: DataField, fields: DataField[]): string | undefined {
  if (field.kind === 'range' && field.end) return field.end;
  const names = new Set((fields ?? []).map((item) => item.name.toLowerCase()));
  const name = field.name ?? '';
  for (const [pattern, build] of RANGE_PAIRS) {
    const match = pattern.exec(name);
    if (!match) continue;
    const candidate = build(match[1]);
    if (names.has(candidate.toLowerCase())) return candidate;
  }
  // 兼容 dtStart/dtEnd 这类大小写不一致的命名
  if (/^dtstart$/i.test(name) && names.has('dtend')) {
    return fields.find((item) => item.name.toLowerCase() === 'dtend')!.name;
  }
  return undefined;
}

/** 是否区间字段 */
export function isRangeField(field: DataField, fields: DataField[] = []): field is DataField & { end: string } {
  return !!findRangeEnd(field, fields);
}

/**
 * 判定搜索控件。
 *
 * @param field 字段元数据
 * @param fields 全部搜索字段（用于识别成对区间）
 * @returns 控件类型与可选结束字段
 */
export function resolveSearchControl(field: DataField, fields: DataField[] = []): { control: SearchControl; end?: string } {
  const widget = resolveWidget(field).widget;
  const end = findRangeEnd(field, fields);

  if (isKeywordField(field)) return { control: 'keyword' };

  // 大基数关联（用户等）：远程模糊选择，提交关联编号
  if (isUserField(field)) return { control: 'user' };

  // 关联表映射：有关联表信息时不渲染数字区间，按数据源/远程搜索区分
  const provider = readMapProvider(field);
  if (provider) {
    if (hasDataSource(field)) return { control: isMultipleField(field) ? 'multi' : 'select', end };
    return { control: 'map' };
  }

  if (end) {
    if (widget === 'date' || widget === 'datetime') return { control: 'dateRange', end };
    if (widget === 'number' || widget === 'mapInput') return { control: 'numberRange', end };
  }

  if (widget === 'area') return { control: 'area' };
  if (field.lovCode) {
    const multiple = widget === 'lovMulti' || !!field.multiple;
    return { control: multiple ? 'lovMulti' : 'lov', end };
  }
  if (hasDataSource(field)) return { control: isMultipleField(field) ? 'multi' : 'select', end };
  if (widget === 'switch') return { control: 'bool' };
  if (widget === 'date' || widget === 'datetime') return { control: 'date', end };
  if (widget === 'number' || widget === 'mapInput') {
    // 无数据源、无映射的纯数值列：区间查询对运维无意义，按约定不提供该搜索项
    return { control: 'hidden' };
  }
  if (widget === 'select') return { control: isMultipleField(field) ? 'multi' : 'select', end };
  return { control: 'text', end };
}

/**
 * 过滤可渲染的搜索项。
 *
 * @param fields 搜索字段元数据
 * @returns 去掉 `hidden` 判定后的字段；关键字项保留
 */
export function visibleSearchFields(fields: DataField[]): DataField[] {
  return (fields ?? []).filter((field) => resolveSearchControl(field, fields).control !== 'hidden');
}

/** 值是否为空（用于剔除空条件） */
export function isEmptySearchValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * 从搜索表单构建请求参数。
 *
 * @param fields 搜索字段元数据
 * @param form 搜索表单模型
 * @returns 请求参数；区间字段同时产出 start/end 两个参数，多值以逗号串提交
 */
export function buildSearchParams(
  fields: DataField[],
  form: Record<string, unknown>,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const handled = new Set<string>();

  for (const field of fields) {
    if (handled.has(field.name.toLowerCase())) continue;
    const { control, end } = resolveSearchControl(field, fields);
    if (end && (control === 'dateRange' || control === 'numberRange')) {
      const start = form[field.name];
      const endValue = form[end];
      if (!isEmptySearchValue(start)) params[field.name] = normalizeSearchValue(start);
      if (!isEmptySearchValue(endValue)) params[end] = normalizeSearchValue(endValue);
      handled.add(end.toLowerCase());
      continue;
    }
    const value = form[field.name];
    if (isEmptySearchValue(value)) continue;
    params[field.name] = normalizeSearchValue(value);
  }
  return params;
}

/** 多值统一为逗号串，字符串去空格 */
function normalizeSearchValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean).join(',');
  return typeof value === 'string' ? value.trim() : value;
}

/** 关键字输入占位符 */
export function searchPlaceholder(field: DataField): string {
  if (isKeywordField(field)) return tx('请输入关键字');
  const label = field.displayName || field.name;
  if (field.typeName === 'Boolean') return tx('请选择{0}', label);
  if (hasDataSource(field) || field.kind === 'range' || field.end) return tx('请选择{0}', label);
  return tx('请输入{0}', label);
}

/** 是否有任何搜索条件 */
export function hasSearchConditions(params: Record<string, unknown>): boolean {
  return Object.keys(params).length > 0;
}

/** 多值拆分（数组 / 逗号串 / JSON 数组） */
export function toSearchArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (value === null || value === undefined || value === '') return [];
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      /* 按逗号串处理 */
    }
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
}