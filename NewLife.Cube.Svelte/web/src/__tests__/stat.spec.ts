import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { computeClientStat } from '#lib/utils/stat.ts';

const fields = [
  { name: 'Id', typeName: 'Int32', primaryKey: true },
  { name: 'Amount', typeName: 'Decimal' },
  { name: 'Count', typeName: 'Int32' },
  { name: 'Name', typeName: 'String' },
] as DataField[];

describe('统计行', () => {
  it('数值字段按当前页求和，跳过主键与文本', () => {
    const stat = computeClientStat(fields, [
      { id: 1, amount: 12.5, count: 2, name: 'a' },
      { id: 2, amount: 7.5, count: 3, name: 'b' },
    ]);
    expect(stat).toEqual({ Amount: 20, Count: 5 });
    expect(stat).not.toHaveProperty('Id');
    expect(stat).not.toHaveProperty('Name');
  });

  it('空数据或无数值字段返回 null', () => {
    expect(computeClientStat(fields, [])).toBeNull();
    expect(computeClientStat([{ name: 'Name', typeName: 'String' } as DataField], [{ name: 'a' }])).toBeNull();
  });
});
