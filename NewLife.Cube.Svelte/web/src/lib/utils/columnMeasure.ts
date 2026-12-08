/**
 * 列表列宽测量（SPA-21s）。
 *
 * 声明了 `minWidth` / `columnMaxWidth` 的列按内容在区间内自适应：
 * - 内容短时取最小值；
 * - 内容长时撑到上限，上限之外的文本由单元格省略并提供悬浮全文；
 * - 未声明区间的列返回 null，保持原有列宽规则。
 *
 * 这里只测量与裁剪，不碰组件状态，页面负责把结果写回列宽样式。
 */
import { clampColumnWidth, widthRangeOf, type ColumnWidthRange } from './columnWidth.ts';

/** 测量依赖：容器查询与单元格内容读取 */
export interface ColumnMeasureDeps {
  /** 查询列单元格（按列名） */
  cellsOf: (column: string) => ArrayLike<Element>;
  /** 读取元素内容宽度；缺省用 scrollWidth */
  contentWidthOf?: (element: Element) => number;
}

/** 单元格左右内边距（px-3 = 24px），与表格样式保持一致 */
export const CELL_PADDING = 24;

/**
 * 测量一批列的内容宽度（含内边距）。
 *
 * @param range 列宽区间
 * @param cells 该列的单元格
 * @param contentWidthOf 内容宽度读取函数
 * @returns 裁剪后的列宽；区间与单元格都没有时返回 min
 */
export function measureColumnWidth(
  range: ColumnWidthRange,
  cells: ArrayLike<Element>,
  contentWidthOf: (element: Element) => number = defaultContentWidth,
): number {
  let widest = range.min;
  for (let index = 0; index < cells.length; index++) {
    const cell = cells[index];
    if (!cell) continue;
    const content = (cell.firstElementChild as Element | null) ?? cell;
    widest = Math.max(widest, Math.ceil(contentWidthOf(content)) + CELL_PADDING);
  }
  return clampColumnWidth(range, widest) ?? range.min;
}

/** 默认内容宽度：scrollWidth（DOM 元素才有） */
function defaultContentWidth(element: Element): number {
  const width = (element as HTMLElement).scrollWidth;
  return Number.isFinite(width) ? width : 0;
}

/**
 * 测量列表全部声明区间的列。
 *
 * @param fields 列表字段（只需名字与列宽区间）
 * @param deps 单元格查询与内容宽度读取
 * @returns 列名 → 列宽；未声明区间的列不出现在结果里
 */
export function measureColumns(
  fields: Array<{ name: string } & Record<string, unknown>>,
  deps: ColumnMeasureDeps,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const field of fields ?? []) {
    const range = widthRangeOf(field);
    if (!range) continue;
    out[field.name] = measureColumnWidth(range, deps.cellsOf(field.name), deps.contentWidthOf);
  }
  return out;
}
