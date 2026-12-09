/**
 * 列表列宽区间（SPA-21s）。
 *
 * 后端 `ListField.MinWidth` / `ColumnMaxWidth` 以 `minWidth` / `columnMaxWidth` 下发，
 * 字段元数据可能给 PascalCase（`MinWidth`）。页面按内容测量后把宽度裁剪到区间内，
 * 超过上限由单元格省略并提供悬浮全文；未声明的列保持原有列宽规则。
 */
import { resolveWidthRange } from '@newlifex/cube';

/** 列宽区间 */
export interface ColumnWidthRange {
  /** 下限（像素） */
  min: number;
  /** 上限（像素） */
  max: number;
}

/**
 * 读取字段声明的列宽区间。
 *
 * 区间归一已上收到 `@newlifex/cube`：单端补齐默认上下限、写反自动交换。
 *
 * @param field 字段元数据
 * @returns 区间；未声明时返回 null
 */
export function widthRangeOf(field: Record<string, unknown> | null | undefined): ColumnWidthRange | null {
  if (!field) return null;
  const range = resolveWidthRange(field as never);
  return range ? { min: range.min, max: range.max } : null;
}

/**
 * 把内容宽度裁剪到区间内。
 *
 * @param range 列宽区间
 * @param contentWidth 实测内容宽度（含内边距）
 * @returns 列宽；未声明区间时为 null
 */
export function clampColumnWidth(range: ColumnWidthRange | null, contentWidth: number): number | null {
  if (!range) return null;
  return Math.min(range.max, Math.max(range.min, Math.ceil(contentWidth)));
}
