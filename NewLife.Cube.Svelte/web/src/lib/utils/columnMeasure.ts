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

/** 测量依赖：容器查询与内容读取（全部注入式，便于单测；不依赖真实布局） */
export interface ColumnMeasureDeps {
  /** 一次查询表格内全部 `[data-col]` 单元格，按列名分组（只查一次 DOM） */
  queryCells: () => Map<string, ArrayLike<Element>>;
  /** 读取元素内容宽度；缺省用 scrollWidth */
  contentWidthOf?: (element: Element) => number;
  /**
   * 测量前临时把列宽撑到下限，绕过表格把单元格夹紧到当前渲染宽度的问题。
   * 页面实现为：给单元格设 `min-width=range.min; width=range.min` 后先读再还原（或离屏测量）。
   */
  applyMinWidth?: (cells: ArrayLike<Element>, minWidth: number) => void;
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
 * - 未声明区间的列直接跳过，不参与 DOM 测量；
 * - 单元格一次性查询后按列名分组，避免每列都做一次全表选择；
 * - 测量前施加下限，短内容列才能达到 `minWidth`。
 *
 * @param fields 列表字段（只需名字与列宽区间）
 * @param deps 单元格查询、内容读取与下限施加
 * @returns 列名 → 列宽；未声明区间的列不出现在结果里
 */
export function measureColumns(
  fields: Array<{ name: string } & Record<string, unknown>>,
  deps: ColumnMeasureDeps,
): Record<string, number> {
  const declared = (fields ?? []).filter((field) => widthRangeOf(field as Record<string, unknown>) !== null);
  if (!declared.length) return {};

  const groups = deps.queryCells();
  const out: Record<string, number> = {};
  for (const field of declared) {
    const range = widthRangeOf(field as Record<string, unknown>)!;
    const cells = groups.get(field.name) ?? [];
    deps.applyMinWidth?.(cells, range.min);
    out[field.name] = measureColumnWidth(range, cells, deps.contentWidthOf);
  }
  return out;
}
