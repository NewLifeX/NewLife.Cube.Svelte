import { describe, expect, it } from 'vitest';
import {
  applyPermissionActionToTree,
  availableMask,
  buildPermissionString,
  flattenPermissionTree,
  lockedMask,
  readonlyMask,
  type PermissionNodeLike,
} from '#lib/utils/permission.ts';

const tree: PermissionNodeLike[] = [
  {
    id: 1,
    name: 'Admin',
    flags: [
      { value: 1, name: '查看' },
      { value: 2, name: '新增' },
      { value: 4, name: '修改' },
      { value: 8, name: '删除' },
      { value: 64, name: '导出' },
    ],
    granted: 0,
    children: [
      { id: 11, name: 'Admin/User', flags: [{ value: 1, name: '查看' }, { value: 2, name: '新增' }], granted: 2 },
    ],
  },
  { id: 2, name: 'Cube', flags: [{ value: 1, name: '查看' }], granted: 1 },
];

describe('权限整菜单快捷操作（SPA-49r）', () => {
  it('全部权限授予所有可用位，清空权限置零', () => {
    const all = applyPermissionActionToTree(tree, { 1: 0, 11: 2, 2: 1 }, 'all');
    expect(all[1]).toBe(1 | 2 | 4 | 8 | 64);
    expect(all[11]).toBe(3);

    const cleared = applyPermissionActionToTree(tree, { 1: 5, 11: 2, 2: 1 }, 'clear');
    expect(cleared).toEqual({ 1: 0, 11: 0, 2: 0 });
  });

  it('只读权限按名称保留查看/导出类位', () => {
    expect(readonlyMask(tree[0])).toBe(1 | 64);
    expect(readonlyMask(tree[1])).toBe(1);
    // 名称识别不到时退化为最小可用位
    expect(readonlyMask({ id: 3, name: 'X', flags: [{ value: 4, name: '启用' }, { value: 8, name: '停用' }] })).toBe(4);

    const readonly = applyPermissionActionToTree(tree, { 1: 0, 11: 2, 2: 0 }, 'readonly');
    expect(readonly[1]).toBe(1 | 64);
    expect(readonly[11]).toBe(1);
  });

  it('受限模式只改动自己拥有的位，其它位保持原状', () => {
    const owned = 1 | 2;
    expect(availableMask(tree[0], owned)).toBe(1 | 2);
    expect(lockedMask(tree[0], owned)).toBe(4 | 8 | 64);

    const next = applyPermissionActionToTree(tree, { 1: 8, 11: 0, 2: 1 }, 'clear', owned);
    // 自己没有的位（删除）保留，自己拥有的位被清空
    expect(next[1]).toBe(8);
    expect(next[11]).toBe(0);

    const all = applyPermissionActionToTree(tree, { 1: 0, 11: 0, 2: 1 }, 'all', owned);
    expect(all[1]).toBe(1 | 2);
  });

  it('权限串只保留非零项，先序遍历整棵树', () => {
    expect(flattenPermissionTree(tree).map((node) => node.id)).toEqual([1, 11, 2]);
    expect(buildPermissionString({ 1: 0, 11: 3, 2: 1 })).toBe('2#1,11#3');
    expect(buildPermissionString({ 11: 3, 2: 1, 1: 0 })).toBe('2#1,11#3');
  });
});
