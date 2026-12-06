import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import {
  isMenuSearchable,
  searchMenuItems,
  searchableLeafMenus,
  searchableRootMenus,
} from '#lib/utils/menuSearch.ts';

const menus = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    parentId: 0,
    url: '/Admin',
    visible: true,
    children: [
      {
        id: 2,
        name: 'User',
        displayName: '用户管理',
        parentId: 1,
        url: '/Admin/User',
        visible: true,
        pinYin: 'yonghuguanli',
        initials: 'yhgl',
        children: [],
      },
      {
        id: 3,
        name: 'TenantUser',
        displayName: '租户关系',
        parentId: 1,
        url: '/Admin/TenantUser',
        visible: false,
        searchable: false,
        children: [],
      },
      {
        id: 4,
        name: 'Hidden',
        displayName: '隐藏页面',
        parentId: 1,
        url: '/Admin/Hidden',
        visible: false,
        children: [],
      },
      {
        id: 5,
        name: 'TenantGroup',
        displayName: '租户分组',
        parentId: 1,
        url: '/Admin/TenantGroup',
        visible: true,
        searchable: false,
        children: [
          {
            id: 6,
            name: 'TenantChild',
            displayName: '租户子页',
            parentId: 5,
            url: '/Admin/TenantGroup/Child',
            visible: true,
            children: [],
          },
        ],
      },
    ],
  },
  {
    id: 7,
    name: 'TenantRoot',
    displayName: '租户入口',
    parentId: 0,
    url: '/Admin/TenantRoot',
    visible: true,
    searchable: false,
    children: [],
  },
  {
    id: 8,
    name: 'HiddenRoot',
    displayName: '隐藏根',
    parentId: 0,
    url: '/Admin/HiddenRoot',
    visible: false,
    children: [],
  },
] as MenuItem[];

/** 构造完整菜单节点，避免用 unknown 双重断言绕过类型检查 */
const searchableItem = (searchable?: boolean): MenuItem & { searchable?: boolean } => ({
  id: 1,
  name: 'SearchableItem',
  displayName: '可搜索项',
  parentId: 0,
  url: '/Searchable',
  visible: true,
  searchable,
  children: [],
});

describe('菜单搜索 searchable 门禁', () => {
  it('仅显式 searchable=false 不参与搜索，未声明或 true 沿用原行为', () => {
    expect(isMenuSearchable(searchableItem(false))).toBe(false);
    expect(isMenuSearchable(searchableItem(true))).toBe(true);
    expect(isMenuSearchable(searchableItem())).toBe(true);
    expect(isMenuSearchable(null)).toBe(false);
    expect(isMenuSearchable(undefined)).toBe(false);
  });

  it('普通候选保留隐藏菜单，只剔除显式 searchable=false；其未标记子项仍保留', () => {
    expect(searchableLeafMenus(menus).map((item) => item.name)).toEqual([
      'Admin',
      'User',
      'Hidden',
      'TenantChild',
      'HiddenRoot',
    ]);
  });

  it('`~` 根级候选同样只剔除显式 searchable=false', () => {
    expect(searchableRootMenus(menus).map((item) => item.name)).toEqual(['Admin', 'HiddenRoot']);
  });

  it('TenantUser 等显式排除项不命中，未标记隐藏菜单仍可搜到', () => {
    expect(searchMenuItems(menus, '租户').map((item) => item.name)).toEqual(['TenantChild']);
    expect(searchMenuItems(menus, 'TenantUser')).toEqual([]);
    expect(searchMenuItems(menus, '隐藏').map((item) => item.name)).toEqual(['Hidden', 'HiddenRoot']);
  });

  it('空关键字预览排除显式项，但保留未标记隐藏菜单', () => {
    const preview = searchMenuItems(menus, '').map((item) => item.name);
    expect(preview).toEqual(['Admin', 'User', 'Hidden', 'TenantChild', 'HiddenRoot']);
    expect(preview).not.toContain('TenantUser');
    expect(preview).not.toContain('TenantGroup');
    expect(preview).not.toContain('TenantRoot');
  });

  it('`~` 模式只查一级菜单，并排除显式 searchable=false', () => {
    expect(searchMenuItems(menus, '~').map((item) => item.name)).toEqual(['Admin', 'HiddenRoot']);
    expect(searchMenuItems(menus, '~租户')).toEqual([]);
    expect(searchMenuItems(menus, '~隐藏').map((item) => item.name)).toEqual(['HiddenRoot']);
  });

  it('保留拼音全拼、首字母与条数限制', () => {
    expect(searchMenuItems(menus, 'yonghu').map((item) => item.name)).toEqual(['User']);
    expect(searchMenuItems(menus, 'yhgl').map((item) => item.name)).toEqual(['User']);
    expect(searchMenuItems(menus, '', 50, 2).map((item) => item.name)).toEqual(['Admin', 'User']);
  });
});