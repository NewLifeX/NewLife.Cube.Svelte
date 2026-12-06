import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import { filterMenus, findMenuChain, flattenMenus, leafMenus, menuHref, resolveListPageHeader, visibleMenus, isMenuActive, type MenuItemWithRemark } from '#lib/utils/menu.ts';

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

  it('父子菜单同时命中时取最深链', () => {
    const tree = [
      { id: 1, name: 'Admin', displayName: '系统管理', parentId: 0, url: '/Admin', visible: true, children: [
        { id: 2, name: 'User', displayName: '用户', parentId: 1, url: '/Admin/User', visible: true, children: [] },
      ] },
      { id: 3, name: 'Cube', displayName: '魔方', parentId: 0, url: '/Cube', visible: true, children: [] },
    ] as MenuItem[];
    expect(findMenuChain(tree, '/Admin/User').map((item) => item.name)).toEqual(['Admin', 'User']);
    expect(findMenuChain(tree, '/Admin/User/1').map((item) => item.name)).toEqual(['Admin', 'User']);
    expect(findMenuChain(tree, '/Cube/App').map((item) => item.name)).toEqual(['Cube']);
  });

  it('相对路径补前导斜杠，绝对地址原样返回', () => {
    expect(menuHref('School/Student')).toBe('/School/Student');
    expect(menuHref('/School/Student')).toBe('/School/Student');
    expect(menuHref('https://newlifex.com')).toBe('https://newlifex.com');
    expect(menuHref('~/Admin/User')).toBe('/Admin/User');
    expect(menuHref('')).toBe('');
  });

  it('不可见菜单与空分组不渲染', () => {
    const source = [
      ...menus,
      { id: 9, name: 'Hidden', displayName: '隐藏', parentId: 0, url: '/Hidden', visible: false, children: [] },
      { id: 10, name: 'Empty', displayName: '空分组', parentId: 0, url: '', visible: true, children: [] },
    ] as MenuItem[];
    expect(visibleMenus(source).map((item) => item.name)).toEqual(['School', 'Admin']);
    expect(filterMenus(source, '').map((item) => item.name)).toEqual(['School', 'Admin']);
  });

  it('路径高亮包含子路径，父级菜单用于链式高亮', () => {
    expect(isMenuActive('/Admin/User', '/Admin/User')).toBe(true);
    expect(isMenuActive('/Admin/User', '/Admin/User/123')).toBe(true);
    expect(isMenuActive('/Admin', '/Admin/User')).toBe(true);
    expect(isMenuActive('/School/Student', '/Admin/User')).toBe(false);
  });

  it('列表页头左侧菜单名、右侧备注，并去除首尾空白', () => {
    const headerMenus = [
      { id: 20, name: 'Student', displayName: '学生', parentId: 0, url: '/School/Student', remark: '  学生档案与班级信息  ', visible: true, children: [] },
      { id: 21, name: 'Class', displayName: '班级', parentId: 0, url: '/School/Class', remark: '   ', visible: true, children: [] },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(headerMenus, '/School/Student')).toEqual({ title: '学生', remark: '学生档案与班级信息' });
    expect(resolveListPageHeader(headerMenus, '/School/Class')).toEqual({ title: '班级', remark: '' });
  });

  it('列表页头精确 URL 优先于短路径后缀', () => {
    const edgeMenus = [
      { id: 30, name: 'ShortStudent', displayName: '短路径学生', parentId: 0, url: '/Student', remark: '短路径备注', visible: true, children: [] },
      { id: 31, name: 'Student', displayName: '学生', parentId: 0, url: '/School/Student', remark: '精确路径备注', visible: true, children: [] },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(edgeMenus, '/School/Student')).toEqual({ title: '学生', remark: '精确路径备注' });
  });

  it('列表页头隐藏菜单的精确 URL 优先于可见菜单的后缀', () => {
    const edgeMenus = [
      { id: 40, name: 'ShortStudent', displayName: '短路径学生', parentId: 0, url: '/Student', remark: '短路径备注', visible: true, children: [] },
      { id: 41, name: 'HiddenStudent', displayName: '隐藏精确学生', parentId: 0, url: '/School/Student', remark: '隐藏精确备注', visible: false, children: [] },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(edgeMenus, '/School/Student')).toEqual({ title: '隐藏精确学生', remark: '隐藏精确备注' });
  });

  it('列表页头相同 URL 可见优先，只有隐藏菜单时兜底', () => {
    const hidden = { id: 50, name: 'UserHidden', displayName: '隐藏用户', parentId: 0, url: '/Admin/User', remark: '隐藏备注', visible: false, children: [] } as MenuItemWithRemark;
    const visible = { id: 51, name: 'User', displayName: '可见用户', parentId: 0, url: '/Admin/User', remark: '可见备注', visible: true, children: [] } as MenuItemWithRemark;

    expect(resolveListPageHeader([hidden, visible], '/Admin/User')).toEqual({ title: '可见用户', remark: '可见备注' });
    expect(resolveListPageHeader([hidden], '/Admin/User')).toEqual({ title: '隐藏用户', remark: '隐藏备注' });
  });

  it('列表页头后缀兜底选择最长 URL，同 URL 时可见优先', () => {
    const edgeMenus = [
      { id: 60, name: 'ShortStudent', displayName: '短路径学生', parentId: 0, url: '/Student', remark: '短路径备注', visible: true, children: [] },
      { id: 61, name: 'HiddenStudent', displayName: '隐藏长路径学生', parentId: 0, url: '/School/Student', remark: '隐藏长路径备注', visible: false, children: [] },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(edgeMenus, '/tenant/School/Student')).toEqual({ title: '隐藏长路径学生', remark: '隐藏长路径备注' });

    const sameUrlMenus = [
      { ...edgeMenus[1], id: 62, displayName: '隐藏后缀学生', remark: '隐藏后缀备注' },
      { ...edgeMenus[1], id: 63, displayName: '可见后缀学生', remark: '可见后缀备注', visible: true },
    ] as MenuItemWithRemark[];
    expect(resolveListPageHeader(sameUrlMenus, '/tenant/School/Student')).toEqual({ title: '可见后缀学生', remark: '可见后缀备注' });
  });

  it('列表页头支持大小写、尾斜杠、详情子路径与候选路径顺序', () => {
    const headerMenus = [
      { id: 70, name: 'Student', displayName: '学生', parentId: 0, url: '/School/Student', remark: '学生备注', visible: true, children: [] },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(headerMenus, '/school/student/')).toEqual({ title: '学生', remark: '学生备注' });
    expect(resolveListPageHeader(headerMenus, '/School/Student/Edit/1')).toEqual({ title: '学生', remark: '学生备注' });
    expect(resolveListPageHeader(headerMenus, ['/missing', '/School/Student'])).toEqual({ title: '学生', remark: '学生备注' });
  });

  it('列表页头显示名纯空白时回退 name，未命中与快捷入口返回空串', () => {
    const blankMenus = [
      { id: 80, name: '  StudentKey  ', displayName: '   ', parentId: 0, url: '/School/Student', remark: '  备注  ', visible: true, children: [] },
    ] as MenuItemWithRemark[];

    expect(resolveListPageHeader(blankMenus, '/School/Student')).toEqual({ title: 'StudentKey', remark: '备注' });
    expect(resolveListPageHeader([], '/School/Student')).toEqual({ title: '', remark: '' });
    expect(resolveListPageHeader(blankMenus, '/Unknown')).toEqual({ title: '', remark: '' });
    expect(resolveListPageHeader(blankMenus, '   ')).toEqual({ title: '', remark: '' });
    // 分组菜单不能以前缀抢占不存在的子页面
    expect(resolveListPageHeader(menus, '/School/Ghost')).toEqual({ title: '', remark: '' });

    const quickMenus = [
      { id: 81, name: '~', displayName: '快捷入口', parentId: 0, url: '~', visible: true, children: [] },
      { id: 82, name: 'QuickStudent', displayName: '快捷学生', parentId: 0, url: '/School/Student', remark: '快捷备注', visible: true, children: [] },
    ] as MenuItemWithRemark[];
    expect(resolveListPageHeader(quickMenus, '/School/Student')).toEqual({ title: '快捷学生', remark: '快捷备注' });
  });
});
