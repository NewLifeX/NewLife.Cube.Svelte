import { describe, expect, it } from 'vitest';
import { clampColumnWidth, widthRangeOf } from '#lib/utils/columnWidth.ts';
import { CELL_PADDING, measureColumnWidth, measureColumns } from '#lib/utils/columnMeasure.ts';

/**
 * SPA-21s 列宽最小最大自适应。
 *
 * 页面按内容测量后把宽度裁剪到区间内；这里校验区间读取、测量与裁剪规则本身。
 */
describe('列宽最小最大自适应（SPA-21s）', () => {
  it('camelCase 与 PascalCase 元数据都能读出列宽区间', () => {
    expect(widthRangeOf({ minWidth: 120, columnMaxWidth: 320 })).toEqual({ min: 120, max: 320 });
    expect(widthRangeOf({ MinWidth: 120, ColumnMaxWidth: 320 })).toEqual({ min: 120, max: 320 });
    expect(widthRangeOf({ minWidth: '160' })).toEqual({ min: 160, max: 160 });
  });

  it('未声明列保持原样，只声明下限等价固定宽度，逆序区间自动纠正', () => {
    expect(widthRangeOf({ name: 'Name' })).toBeNull();
    expect(widthRangeOf(null)).toBeNull();
    expect(widthRangeOf({ minWidth: 0, columnMaxWidth: 0 })).toBeNull();
    expect(widthRangeOf({ minWidth: 300, columnMaxWidth: 200 })).toEqual({ min: 200, max: 300 });
  });

  it('内容短时取最小值，长时撑到上限后截断', () => {
    const range = widthRangeOf({ minWidth: 120, columnMaxWidth: 320 });
    expect(clampColumnWidth(range, 40)).toBe(120);
    expect(clampColumnWidth(range, 210)).toBe(210);
    expect(clampColumnWidth(range, 900)).toBe(320);
    expect(clampColumnWidth(null, 900)).toBeNull();
  });

  it('按单元格实测内容撑开：短内容取下限，长内容到上限，未声明列不参与', () => {
    const field = { name: 'OAuthType', minWidth: 120, columnMaxWidth: 300 };
    const cellsOf = (column: string) =>
      column === 'OAuthType'
        ? ([{ scrollWidth: 260 }, { scrollWidth: 80 }] as unknown as ArrayLike<Element>)
        : ([] as unknown as ArrayLike<Element>);
    const widths = measureColumns([field, { name: 'Name' }], { cellsOf });
    expect(widths).toEqual({ OAuthType: 284 });

    const long = measureColumnWidth({ min: 120, max: 300 }, [{ scrollWidth: 900 }] as unknown as ArrayLike<Element>);
    expect(long).toBe(300);
    expect(CELL_PADDING).toBe(24);
  });
});
