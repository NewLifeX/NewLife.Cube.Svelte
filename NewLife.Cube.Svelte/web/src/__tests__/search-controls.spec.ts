import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { buildSearchParams, findRangeEnd, resolveSearchControl, toSearchArray } from '#lib/utils/search.ts';

const fields = [
  { name: 'Q', kind: 'keyword', displayName: '关键字' },
  { name: 'Enable', typeName: 'Boolean', displayName: '启用' },
  { name: 'Sex', dataSource: { '1': '男', '2': '女' }, displayName: '性别' },
  { name: 'RoleIds', dataSource: { '1': '管理员', '2': '普通' }, multiple: true, displayName: '角色' },
  { name: 'ScoreMin', typeName: 'Int32', displayName: '积分' },
  { name: 'ScoreMax', typeName: 'Int32', displayName: '积分' },
  { name: 'dtStart', typeName: 'DateTime', displayName: '开始' },
  { name: 'dtEnd', typeName: 'DateTime', displayName: '结束' },
  { name: 'AreaId', itemType: 'area', typeName: 'Int32', displayName: '地区' },
  { name: 'Status', lovCode: 'StatusEnum', typeName: 'Int32', displayName: '状态' },
  { name: 'UserId', itemType: 'user', typeName: 'Int32', displayName: '用户' },
] as DataField[];

describe('搜索控件判定', () => {
  it('布尔、枚举单选、数据源多选、地区、LOV', () => {
    expect(resolveSearchControl(fields[1], fields).control).toBe('bool');
    expect(resolveSearchControl(fields[2], fields).control).toBe('select');
    expect(resolveSearchControl(fields[3], fields).control).toBe('multi');
    expect(resolveSearchControl(fields[8], fields).control).toBe('area');
    expect(resolveSearchControl(fields[9], fields).control).toBe('lov');
  });

  it('识别成对数值与日期区间', () => {
    expect(findRangeEnd(fields[4], fields)).toBe('ScoreMax');
    expect(resolveSearchControl(fields[4], fields)).toEqual({ control: 'numberRange', end: 'ScoreMax' });
    expect(resolveSearchControl(fields[6], fields)).toEqual({ control: 'dateRange', end: 'dtEnd' });
  });

  it('有 dataSource 的整型字段优先下拉，不落成数值区间', () => {
    const field = { name: 'Level', typeName: 'Int32', dataSource: { '1': '低', '2': '高' } } as DataField;
    expect(resolveSearchControl(field, [field]).control).toBe('select');
  });

  it('itemType=user 使用远程用户选择，不落成文本或数值输入', () => {
    const field = { name: 'UserId', itemType: 'user', typeName: 'Int32', displayName: '用户' } as DataField;
    expect(resolveSearchControl(field, [field])).toEqual({ control: 'user' });
  });
});

describe('搜索参数', () => {
  it('关键字按字段名提交（通常为 q）', () => {
    expect(buildSearchParams([{ name: 'q', kind: 'keyword' } as DataField], { q: ' 张三 ' })).toEqual({ q: '张三' });
  });

  it('多选数组以逗号串提交，空数组剔除', () => {
    expect(buildSearchParams(fields, { RoleIds: ['1', '2'], Sex: '' })).toEqual({ RoleIds: '1,2' });
  });

  it('区间成对提交，未填写的一端不提交', () => {
    expect(buildSearchParams(fields, { ScoreMin: 10, ScoreMax: '' })).toEqual({ ScoreMin: 10 });
    expect(buildSearchParams(fields, { dtStart: '2026-01-01', dtEnd: '2026-02-01' })).toEqual({
      dtStart: '2026-01-01',
      dtEnd: '2026-02-01',
    });
  });

  it('拆分多值：数组 / 逗号串 / JSON', () => {
    expect(toSearchArray(['1', '2'])).toEqual(['1', '2']);
    expect(toSearchArray('1, 2')).toEqual(['1', '2']);
    expect(toSearchArray('["a","b"]')).toEqual(['a', 'b']);
    expect(toSearchArray('')).toEqual([]);
  });
});
