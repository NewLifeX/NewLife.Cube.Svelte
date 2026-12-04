import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { buildSearchParams, hasSearchConditions, isKeywordField, isRangeField, searchPlaceholder } from '#lib/utils/search.ts';

const fields = [
  { name: 'Q', kind: 'keyword', displayName: '关键字' },
  { name: 'CreateTime', kind: 'range', end: 'dtEnd', typeName: 'DateTime', displayName: '创建时间' },
  { name: 'Sex', dataSource: { '1': '男' }, displayName: '性别' },
  { name: 'Name', typeName: 'String', displayName: '名称' },
] as DataField[];

describe('搜索参数', () => {
  it('剔除空值并保留有效条件', () => {
    const params = buildSearchParams(fields, { Q: ' 张三 ', Sex: '1', Name: '   ', CreateTime: '', dtEnd: '' });
    expect(params).toEqual({ Q: '张三', Sex: '1' });
  });

  it('区间字段分别产出 start/end 参数', () => {
    const params = buildSearchParams(fields, { CreateTime: '2026-01-01', dtEnd: '2026-02-01' });
    expect(params).toEqual({ CreateTime: '2026-01-01', dtEnd: '2026-02-01' });
  });

  it('识别关键字与区间字段', () => {
    expect(isKeywordField(fields[0])).toBe(true);
    expect(isRangeField(fields[1])).toBe(true);
    expect(isRangeField(fields[2])).toBe(false);
    expect(hasSearchConditions({ Q: 'x' })).toBe(true);
    expect(hasSearchConditions({})).toBe(false);
  });

  it('按字段类型生成占位提示', () => {
    expect(searchPlaceholder(fields[0])).toBe('请输入关键字');
    expect(searchPlaceholder(fields[2])).toBe('请选择性别');
    expect(searchPlaceholder(fields[1])).toBe('请选择创建时间');
    expect(searchPlaceholder(fields[3])).toBe('请输入名称');
  });
});
