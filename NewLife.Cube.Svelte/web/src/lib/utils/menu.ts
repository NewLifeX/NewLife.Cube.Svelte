/**
 * 菜单工具：扁平化、可见性过滤、关键字搜索（保留祖先）、路径面包屑、跳转地址。
 */
import type { MenuItem } from '@newlifex/cube';

/** 菜单是否可见（后端 `visible=false` 时不渲染，权限已由 MenuTree 过滤） */
export function isMenuVisible(item: MenuItem | null | undefined): boolean {
  return !!item && item.visible !== false;
}

/** 递归剔除不可见节点与既无地址又无子菜单的空分组 */
export function visibleMenus(menus: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  for (const item of menus ?? []) {
    if (!isMenuVisible(item)) continue;
    const children = item.children?.length ? visibleMenus(item.children as MenuItem[]) : [];
    if (!item.url && children.length === 0) continue;
    result.push({ ...item, children });
  }
  return result;
}

/** 扁平化菜单树（深度优先） */
export function flattenMenus(menus: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  const walk = (items: MenuItem[]) => {
    for (const item of items) {
      result.push(item);
      if (item.children?.length) walk(item.children as MenuItem[]);
    }
  };
  walk(menus ?? []);
  return result;
}

/**
 * 按关键字过滤菜单树，保留命中节点的祖先链。
 *
 * 命中口径：名称、显示名、拼音全拼、拼音首字母。不可见菜单永远不出现。
 *
 * @param menus 菜单树
 * @param keyword 关键字（空则仅做可见性过滤）
 * @returns 过滤后的菜单树
 */
export function filterMenus(menus: MenuItem[], keyword: string): MenuItem[] {
  const text = (keyword ?? '').trim().toLowerCase();
  const walk = (items: MenuItem[]): MenuItem[] => {
    const result: MenuItem[] = [];
    for (const item of items) {
      if (!isMenuVisible(item)) continue;
      const haystack = [item.name, item.displayName, item.pinYin, item.initials]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const hit = !!text && haystack.includes(text);
      const children = item.children?.length ? walk(item.children as MenuItem[]) : [];
      if (hit || children.length) {
        result.push({ ...item, children: (children.length ? children : hit ? item.children : []) as MenuItem[] });
      } else if (!text && (item.url || children.length)) {
        result.push({ ...item, children: [] });
      }
    }
    return result;
  };
  return walk(menus ?? []);
}

/**
 * 查找路径对应的菜单节点链（根 → 当前）。
 *
 * 同一路径可能同时命中父级与子级，取 URL 最长者作为当前菜单。
 *
 * @param menus 菜单树
 * @param path 当前路径，如 /School/Student
 * @returns 菜单链；未命中返回空数组
 */
export function findMenuChain(menus: MenuItem[], path: string): MenuItem[] {
  const target = (path ?? '').split('?')[0].toLowerCase().replace(/\/+$/, '');
  let best: MenuItem[] = [];
  let bestLength = -1;
  const walk = (items: MenuItem[], chain: MenuItem[]) => {
    for (const item of items) {
      const nextChain = [...chain, item];
      const url = menuHref(item.url).split('?')[0].toLowerCase().replace(/\/+$/, '');
      if (url && (target === url || target.startsWith(`${url}/`)) && url.length > bestLength) {
        best = nextChain;
        bestLength = url.length;
      }
      if (item.children?.length) walk(item.children as MenuItem[], nextChain);
    }
  };
  walk(menus ?? [], []);
  return best;
}

/** 叶子菜单（有 URL 的可跳转项） */
export function leafMenus(menus: MenuItem[]): MenuItem[] {
  return flattenMenus(menus).filter((item) => !!item.url);
}

/**
 * 菜单跳转地址：去掉 MVC 的 `~` 前缀，相对路径补前导斜杠，绝对地址原样返回。
 *
 * @param url 菜单 URL
 * @returns 可跳转地址
 */
export function menuHref(url?: string): string {
  let text = (url ?? '').trim();
  if (!text) return '';
  if (/^(https?:)?\/\//i.test(text)) return text;
  if (text.startsWith('~')) text = text.slice(1);
  return text.startsWith('/') ? text : `/${text}`;
}

/** 当前路径是否命中菜单项（忽略末尾斜杠与查询串） */
export function isMenuActive(url: string | undefined, pathname: string): boolean {
  const href = menuHref(url).split('?')[0].replace(/\/+$/, '').toLowerCase();
  const path = (pathname ?? '').split('?')[0].replace(/\/+$/, '').toLowerCase();
  if (!href || !path) return false;
  if (href === path) return true;
  // 实体子路径（详情/导出）仍归属所属菜单，但不把 /Admin 误判为 /Admin/User 的父级
  return path.startsWith(`${href}/`);
}
