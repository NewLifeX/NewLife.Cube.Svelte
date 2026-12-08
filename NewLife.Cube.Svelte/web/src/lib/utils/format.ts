/**
 * 列表 / 详情 / 统计行的取值与展示格式化。
 *
 * 后端下发的字段名是 PascalCase，行数据键是 camelCase；取值统一走共享包的 getFieldValue。
 * 本模块只负责「值 → 文本」，控件渲染由 FieldInput 负责。
 */
import type { DataField } from '@newlifex/cube';
import { getFieldValue, resolveWidget, splitTimeSpan, timeSpanUnitOfDescription } from '@newlifex/cube';
import { tx } from './i18n.ts';

/** 字段在数据行中的原始值（优先 valueField，如名称列优先取昵称） */
export function rawFieldValue(record: Record<string, unknown> | null | undefined, field: DataField): unknown {
  if (!record || !field) return undefined;
  if (field.valueField) {
    const value = getFieldValue(record, field.valueField);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return getFieldValue(record, field.name);
}

function pad(value: number, size = 2): string {
  return String(value).padStart(size, '0');
}

/**
 * 日期时间格式化：兼容 ISO（2026-12-02T14:03:05）、空格分隔与时间戳。
 *
 * @param value 原始值
 * @param withTime 是否显示时间部分
 * @returns 格式化文本；非法值原样转字符串
 */
export function formatDateTime(value: unknown, withTime = true): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    const text = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return withTime ? `${text} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : text;
  }

  const text = String(value).trim();
  if (!text) return '';
  // 已是常见格式时只做裁剪，避免时区转换改变显示值
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (match) {
    const date = `${match[1]}-${match[2]}-${match[3]}`;
    if (!withTime) return date;
    const time = `${match[4] ?? '00'}:${match[5] ?? '00'}:${match[6] ?? '00'}`;
    return `${date} ${time}`;
  }

  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : day;
}

/** 时长展示：按存储单位换算为 时:分:秒 */
export function formatTimeSpan(field: DataField, value: unknown): string {
  const unit = timeSpanUnitOfDescription(field.description);
  const parts = splitTimeSpan(value, unit);
  const seconds = unit === 'milliseconds' ? String(parts.seconds.toFixed(3)).padStart(6, '0') : pad(parts.seconds);
  return `${pad(parts.hours)}:${pad(parts.minutes)}:${seconds}`;
}

/** 数字展示：百分比/金额/GMK 按 ItemType 格式化，Decimal 按 scale 补齐小数位，其余转字符串 */
export function formatNumber(field: DataField, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const mapping = resolveWidget(field);
  const props = (mapping.props ?? {}) as { percent?: boolean; money?: boolean; gmk?: boolean; precision?: number };
  if (props.percent) {
    const ratio = Math.abs(n) <= 1 ? n * 100 : n;
    const digits = props.precision ?? 0;
    return `${ratio.toFixed(digits)}%`;
  }
  if (props.money) {
    const digits = props.precision ?? 2;
    return `¥${n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  }
  if (props.gmk) return formatGmk(n);
  const type = (field.typeName ?? '').toLowerCase();
  if (type === 'decimal' && field.scale && field.scale > 0) return n.toFixed(field.scale);
  if (Number.isInteger(n) && Math.abs(n) >= 10000) return n.toLocaleString('en-US');
  return String(n);
}

/** 容量/数量缩写：1234 → 1.21K */
export function formatGmk(value: number): string {
  const units = ['', 'K', 'M', 'G', 'T', 'P'];
  let n = Math.abs(value);
  let index = 0;
  while (n >= 1024 && index < units.length - 1) {
    n /= 1024;
    index++;
  }
  const sign = value < 0 ? '-' : '';
  return index === 0 ? `${sign}${Math.round(n)}` : `${sign}${n.toFixed(2).replace(/\.?0+$/, '')}${units[index]}`;
}

/** 多值拆分：逗号串 / 数组 / JSON 数组 */
export function splitMultiValue(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      /* 非 JSON，按逗号串处理 */
    }
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
}

/** 富文本摘要：去标签 + 常见实体还原（列表单元格不渲染 HTML） */
export function htmlToText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** JSON 摘要：压缩为单行并截断，便于列表阅读 */
export function jsonPreview(value: unknown, maxLength = 120): string {
  if (value === null || value === undefined || value === '') return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const compact = String(text).replace(/\s+/g, ' ');
  return compact.length > maxLength ? `${compact.slice(0, maxLength)}…` : compact;
}

/**
 * 单元格文本（列表 / 统计行 / 详情通用）。
 *
 * 规则：字典翻译 → 布尔 → 日期 → 时长 → 数字 → 富文本摘要 / JSON 摘要 → 多值翻译。
 *
 * @param field 字段元数据
 * @param value 原始值
 * @returns 展示文本；空值返回空串
 */
export function formatFieldValue(field: DataField, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';

  const widget = resolveWidget(field).widget;
  if (widget === 'switch') return value === true || value === 'true' || value === 1 || value === '1' ? tx('是') : tx('否');
  if (widget === 'datetime') return formatDateTime(value, true);
  if (widget === 'date') return formatDateTime(value, false);
  if (widget === 'timeSpan') return formatTimeSpan(field, value);
  if (widget === 'number' || widget === 'mapInput') return formatNumber(field, value);
  if (widget === 'html') return htmlToText(value);
  if (widget === 'json') return jsonPreview(value);

  const dataSource = field.dataSource && Object.keys(field.dataSource).length > 0 ? field.dataSource : undefined;
  if (dataSource) {
    const values = splitMultiValue(value);
    if (values.length > 1) return values.map((item) => dataSource[item] ?? item).join('、');
    return dataSource[String(value)] ?? String(value);
  }

  if (Array.isArray(value)) return value.join('、');
  return String(value);
}

/** 链接字段解析：URL 变量替换 + 展示文本（text 支持 {字段} 占位符） */
export function resolveFieldLink(
  field: DataField,
  record: Record<string, unknown>,
): { href: string; text: string; target: '_blank' | '_self' } | null {
  if (!field.url) return null;
  const href = String(field.url).replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = getFieldValue(record, key);
    return value === undefined || value === null ? '' : encodeURIComponent(String(value));
  });
  const rawText = field.text
    ? String(field.text).replace(/\{(\w+)\}/g, (_, key: string) => {
        const value = getFieldValue(record, key);
        return value === undefined || value === null ? '' : String(value);
      })
    : '';
  // 虚拟列没有行值也没有 text 时回退列名，避免整列只剩「-」而失去可点击入口
  const text = rawText || formatFieldValue(field, rawFieldValue(record, field)) || String(field.displayName ?? '');
  const target = field.target === '_blank' ? '_blank' : '_self';
  return { href, text, target };
}

/** 图片字段判定 */
export function isImageField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  return itemType.startsWith('image') || itemType === 'avatar' || itemType === 'photo';
}

/** 文件字段判定 */
export function isFileField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  return itemType.startsWith('file') || itemType === 'attachment' || itemType === 'files';
}

/** 颜色字段判定 */
export function isColorField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'color';
}

/** 图标字段判定 */
export function isIconField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'icon';
}

/** 统计行数值：直接格式化，空列返回空串 */
export function formatStatValue(field: DataField, value: unknown): string {
  return formatFieldValue(field, value);
}

/** JSON 字段判定 */
export function isJsonField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'json';
}

/** 列表「启用/停用」只允许改 `Enable` 字段，其它布尔列（是否推荐等）保持原展示 */
export const INLINE_ENABLE_FIELD = 'Enable';

/** 布尔字段判定：Boolean 类型或开关/勾选控件 */
export function isBooleanField(field: DataField): boolean {
  if (/\bbool(ean)?\b/i.test(field.typeName ?? '')) return true;
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  return itemType === 'boolean' || itemType === 'switch' || itemType === 'checkbox';
}

/**
 * 行可切换启用状态：`Enable` 布尔列 + 可写页面 + 存在主键。
 *
 * 与后端 `Update` 只改 Enable 的语义一致，其它布尔列不出现开关。
 */
export function canToggleEnable(input: {
  field: DataField;
  key: unknown;
  readOnly?: boolean;
  canUpdate?: boolean;
}): boolean {
  const key = input.key;
  return (
    isBooleanField(input.field) &&
    input.field.name === INLINE_ENABLE_FIELD &&
    !input.field.readOnly &&
    key !== undefined &&
    key !== null &&
    key !== '' &&
    input.readOnly !== true &&
    input.canUpdate !== false
  );
}

/** 单元格布尔值归一：兼容 true/false、1/0 与 'true'/'false'/'是'/'否' */
export function toBooleanValue(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    return ['true', '1', '是', 'yes', 'on'].includes(value.trim().toLowerCase());
  }
  return false;
}

/** 行数据的布尔展示值：按行原始值归一，供开关控件的选中态使用 */
export function booleanOfRow(row: Record<string, unknown>, field: DataField): boolean {
  return toBooleanValue(rawFieldValue(row, field));
}

/** 格式化 JSON 文本用于只读详情；非法原文原样返回 */
export function formatJsonText(value: unknown, indent = 2): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  if (!text.trim()) return '';
  try {
    return JSON.stringify(JSON.parse(text), null, Math.max(0, indent)) ?? text;
  } catch {
    return text;
  }
}
