import { describe, expect, it } from 'vitest';
import { clampColumnWidth, widthRangeOf } from '#lib/utils/columnWidth.ts';
import { CELL_PADDING, measureColumnWidth, measureColumns } from '#lib/utils/columnMeasure.ts';
import { detectPagePurpose, isDetailField, sortAuditColumns } from '#lib/utils/pagePurpose.ts';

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

  it('日志实体按用途判定：传原始实体名而非本地化显示名', () => {
    const logFields = [
      { name: 'Category' },
      { name: 'Action', minWidth: 120, columnMaxWidth: 220 },
      { name: 'Remark', minWidth: 320, columnMaxWidth: 640 },
      { name: 'LinkId' },
      { name: 'Success', displayName: 'Result', typeName: 'Boolean' },
      { name: 'UserName' },
      { name: 'TraceId', minWidth: 80, columnMaxWidth: 160 },
      { name: 'CreateTime', minWidth: 90, columnMaxWidth: 160 },
    ];
    expect(detectPagePurpose({ entity: 'Log', route: '/Admin/Log' })).toBe('audit');
    // 本地化显示名不参与判断，仅实体原始名/路由兜底
    expect(detectPagePurpose({ entity: '审计日志', route: '/Admin/Log' })).toBe('audit');
    expect(detectPagePurpose({ entity: '审计日志', route: '/Admin/User' })).toBe('default');
    const ordered = sortAuditColumns(logFields).map((item) => item.name);
    expect(ordered[ordered.length - 1]).toBe('Success');
    expect(ordered.indexOf('Remark')).toBeLessThan(ordered.indexOf('Success'));
    expect(isDetailField(logFields[2])).toBe(true);
  });

  it('按单元格实测内容撑开：短内容取下限，长内容到上限，未声明列不参与', () => {
    const field = { name: 'OAuthType', minWidth: 120, columnMaxWidth: 300 };
    const groups = new Map<string, ArrayLike<Element>>([
      ['OAuthType', [{ scrollWidth: 260 }, { scrollWidth: 80 }] as unknown as ArrayLike<Element>],
    ]);
    const widths = measureColumns([field, { name: 'Name' }], { queryCells: () => groups });
    expect(widths).toEqual({ OAuthType: 284 });

    // 未声明区间时完全不查 DOM
    let queried = 0;
    expect(measureColumns([{ name: 'Name' }], { queryCells: () => { queried++; return groups; } })).toEqual({});
    expect(queried).toBe(0);

    const long = measureColumnWidth({ min: 120, max: 300 }, [{ scrollWidth: 900 }] as unknown as ArrayLike<Element>);
    expect(long).toBe(300);
    expect(CELL_PADDING).toBe(24);
  });

  it('测量前施加下限：被表格夹紧的短内容列也能撑到 minWidth', () => {
    const field = { name: 'TraceId', minWidth: 80, columnMaxWidth: 160 };
    // 模拟布局：未施加下限时 scrollWidth 只有 30（被夹紧），施加后才能量到真实内容
    const cell = { scrollWidth: 30 } as unknown as Element;
    const groups = new Map<string, ArrayLike<Element>>([['TraceId', [cell] as unknown as ArrayLike<Element>]]);
    const applied: number[] = [];
    const widths = measureColumns([field], {
      queryCells: () => groups,
      applyMinWidth: (cells, minWidth) => {
        applied.push(minWidth);
        for (let index = 0; index < cells.length; index++) {
          (cells[index] as unknown as { scrollWidth: number }).scrollWidth = Math.max(minWidth - CELL_PADDING, 30);
        }
      },
    });
    expect(applied).toEqual([80]);
    expect(widths).toEqual({ TraceId: 80 });
  });
});
