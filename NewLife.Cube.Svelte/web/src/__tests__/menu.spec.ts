import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import { filterMenus, findMenuChain, flattenMenus, leafMenus, menuHref } from '$lib/utils/menu';

const menus = [
  {
    id: 1,
    name: 'School',
    displayName: '教务系统',
    parentId: 0,
    url: '/School',
    visible: true,
    children: [
      { id: 2, name: 'Student', displayName: '学生', parentId: 1, url: '/School/Student', visible: true, pinYin: 'xuesheng', initials: 'xs', children: [] },
      { id: 3, name: 'Class', displayName: '班级', parentId: 1, url: '/School/Class', visible: true, pinYin: 'banji', initials: 'bj', children: [] },
    ],
  },
  { id: 4, name: 'Admin', displayName: '系统管理', parentId: 0, url: '/Admin', visible: true, children: [] },
] as MenuItem[];

describe('菜单工具', () => {
  it('扁平化与叶子菜单', () => {
    expect(flattenMenus(menus)).toHaveLength(4);
    expect(leafMenus(menus).map((item) => item.url)).toEqual(['/School', '/School/Student', '/School/Class', '/Admin']);
  });

  it('关键字过滤保留祖先链，并支持拼音与首字母', () => {
    const byName = filterMenus(menus, '学生');
    expect(byName).toHaveLength(1);
    expect(byName[0].children?.map((item) => item.name)).toEqual(['Student']);

    const byPinyin = filterMenus(menus, 'xuesheng');
    expect(byPinyin[0].children?.[0].name).toBe('Student');

    const byInitials = filterMenus(menus, 'bj');
    expect(byInitials[0].children?.[0].name).toBe('Class');

    expect(filterMenus(menus, '')).toHaveLength(2);
  });

  it('查找路径菜单链', () => {
    const chain = findMenuChain(menus, '/School/Student');
    expect(chain.map((item) => item.name)).toEqual(['School', 'Student']);
    expect(findMenuChain(menus, '/Unknown')).toEqual([]);
  });

  it('相对路径补前导斜杠，绝对地址原样返回', () => {
    expect(menuHref('School/Student')).toBe('/School/Student');
    expect(menuHref('/School/Student')).toBe('/School/Student');
    expect(menuHref('https://newlifex.com')).toBe('https://newlifex.com');
    expect(menuHref('')).toBe('');
  });
});
