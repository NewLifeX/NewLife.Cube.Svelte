import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { buildTreeRows, collectTreeKeys, detectTreeField } from '#lib/utils/tree.ts';

describe('树形列表', () => {
  it('按父字段重建层级，父键空/0/-1 视为根', () => {
    const rows = [
      { id: 1, name: '根1', parentId: 0 },
      { id: 2, name: '根2', parentId: -1 },
      { id: 3, name: '子1', parentId: 1 },
      { id: 4, name: '孙1', parentId: 3 },
      { id: 5, name: '根3' },
    ];
    const tree = buildTreeRows(rows, 'Id', 'ParentId');
    expect(tree).toHaveLength(3);
    expect(tree[0].name).toBe('根1');
    const child = (tree[0] as { children: Record<string, unknown>[] }).children[0];
    expect(child.name).toBe('子1');
    expect((child as { children: Record<string, unknown>[] }).children[0].name).toBe('孙1');
  });

  it('父行不存在时作为根，不丢数据', () => {
    const rows = [
      { id: 1, name: '孤儿', parentId: 99 },
      { id: 2, name: '正常', parentId: 0 },
    ];
    const tree = buildTreeRows(rows, 'Id', 'ParentId');
    expect(tree.map((row) => row.name)).toEqual(['孤儿', '正常']);
  });

  it('无根环数据回退扁平列表', () => {
    const rows = [
      { id: 1, name: 'A', parentId: 2 },
      { id: 2, name: 'B', parentId: 1 },
    ];
    expect(buildTreeRows(rows, 'Id', 'ParentId')).toHaveLength(2);
  });

  it('自动识别父字段并排除外键与主键', () => {
    const fields = [
      { name: 'Id', typeName: 'Int32' },
      { name: 'ParentId', typeName: 'Int32' },
      { name: 'Name', typeName: 'String' },
    ] as DataField[];
    expect(detectTreeField(fields, 'Id')).toBe('ParentId');

    const foreign = [{ name: 'ParentId', typeName: 'Int32', parentField: 'X' }] as DataField[];
    expect(detectTreeField(foreign, 'Id')).toBeUndefined();
  });

  it('收集全部节点键', () => {
    const tree = buildTreeRows(
      [
        { id: 1, name: 'A', parentId: 0 },
        { id: 2, name: 'B', parentId: 1 },
      ],
      'Id',
      'ParentId',
    );
    expect(collectTreeKeys(tree, 'Id')).toEqual(['1', '2']);
  });
});
