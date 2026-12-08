/**
 * 列表列宽区间（SPA-21s）。
 *
 * 后端 `ListField.MinWidth` / `ColumnMaxWidth` 以 `minWidth` / `columnMaxWidth` 下发，
 * 字段元数据可能给 PascalCase（`MinWidth`）。页面按内容测量后把宽度裁剪到区间内，
 * 超过上限由单元格省略并提供悬浮全文；未声明的列保持原有列宽规则。
 */

/** 列宽区间 */
export interface ColumnWidthRange {
  /** 下限（像素） */
  min: number;
  /** 上限（像素） */
  max: number;
}

/**
 * 读取列宽区间。
 *
 * - 同时声明上下限：按下限 → 上限区间自适应，逆序时自动纠正；
 * - 只声明下限：等价固定宽度；
 * - 均未声明：返回 null，交给既有列宽规则。
 *
 * @param field 字段元数据（大小写不敏感）
 * @returns 列宽区间；未声明时为 null
 */
export function widthRangeOf(field: Record<string, unknown> | null | undefined): ColumnWidthRange | null {
  if (!field) return null;
  const read = (name: string): number => {
    const pascal = name.replace(/^[a-z]/, (c) => c.toUpperCase());
    const raw = field[name] ?? field[pascal];
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
  };
  const min = read('minWidth');
  const max = read('columnMaxWidth');
  if (min > 0 && max > 0) return min <= max ? { min, max } : { min: max, max: min };
  if (min > 0) return { min, max: min };
  return null;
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
