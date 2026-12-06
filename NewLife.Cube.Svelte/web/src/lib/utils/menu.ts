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

/** 菜单树节点补充备注字段（/Cube/MenuTree 已下发 remark，共享包类型暂未声明） */
export type MenuItemWithRemark = MenuItem & { remark?: string };

/** 列表页头数据：左侧当前菜单名，右侧菜单备注 */
export interface ListPageHeaderInfo {
  /** 当前菜单显示名；未命中为空串 */
  title: string;
  /** 当前菜单备注；无备注为空串 */
  remark: string;
}

/** 路径归一：忽略查询串、大小写与末尾斜杠 */
function normalizeMenuPath(value?: string) {
  const text = String(value ?? '').trim().toLowerCase();
  const query = text.indexOf('?');
  return (query >= 0 ? text.slice(0, query) : text).replace(/\/+$/, '');
}

/** 快捷入口节点（`~` 根或名称带 `~`）不参与页头命名 */
function isQuickMenuNode(item: MenuItem) {
  return (
    String(item.name ?? '').startsWith('~') ||
    String(item.displayName ?? '').startsWith('~') ||
    String(item.url ?? '').trim() === '~'
  );
}

/**
 * 解析列表页头：左侧当前菜单名，右侧菜单备注（/Cube/MenuTree 的 remark）。
 *
 * 先按完整 URL 精确匹配，再按路径后缀（部署前缀）或叶子菜单前缀（详情/子路由）兜底。
 * 兜底阶段优先最长 URL，避免短路径抢占更具体的菜单；相同 URL 时可见菜单优先，隐藏菜单仅作兜底。
 * 显示名先 trim 再回退 name，备注同样 trim；未命中或标题为空时返回空串，由界面隐藏整块。
 *
 * @param menus 后端菜单树
 * @param path 候选路径或候选路径数组，按顺序匹配
 * @returns 页头标题与备注；未命中时两者均为空串
 */
export function resolveListPageHeader(menus: MenuItem[], path: string | string[]): ListPageHeaderInfo {
  const candidates = (Array.isArray(path) ? path : [path])
    .map(normalizeMenuPath)
    .filter((item, index, list) => !!item && list.indexOf(item) === index);
  if (candidates.length === 0) return { title: '', remark: '' };

  const items = flattenMenus(menus ?? []).filter((item) => !isQuickMenuNode(item));
  const toHeader = (item: MenuItemWithRemark): ListPageHeaderInfo => ({
    title: String(item.displayName ?? '').trim() || String(item.name ?? '').trim(),
    remark: String(item.remark ?? '').trim(),
  });
  // 同一 URL 可见优先；隐藏菜单仅作精确或后缀兜底
  const groups = [items.filter((item) => item.visible !== false), items.filter((item) => item.visible === false)];

  // 精确匹配：按候选路径顺序，精确优先于任何后缀/前缀兜底
  for (const candidate of candidates) {
    for (const group of groups) {
      for (const item of group) {
        if (normalizeMenuPath(item.url) !== candidate) continue;
        const header = toHeader(item as MenuItemWithRemark);
        if (header.title) return header;
      }
    }
  }

  // 兜底匹配：路径后缀（部署前缀）或叶子菜单前缀（详情/子路由），取最长 URL，避免短路径抢占
  const matches: { item: MenuItemWithRemark; url: string; candidateIndex: number; order: number; visible: boolean }[] = [];
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
    const candidate = candidates[candidateIndex];
    for (let order = 0; order < items.length; order++) {
      const item = items[order] as MenuItemWithRemark;
      const url = normalizeMenuPath(item.url);
      if (!url) continue;
      // 只允许叶子菜单做前缀匹配，避免 /Admin 这类分组抢占 /Admin/Ghost 等不存在页面
      if (candidate.endsWith(url) || (!item.children?.length && candidate.startsWith(`${url}/`))) {
        matches.push({ item, url, candidateIndex, order, visible: item.visible !== false });
      }
    }
  }
  matches.sort(
    (a, b) =>
      b.url.length - a.url.length ||
      Number(b.visible) - Number(a.visible) ||
      a.candidateIndex - b.candidateIndex ||
      a.order - b.order,
  );
  for (const match of matches) {
    const header = toHeader(match.item);
    if (header.title) return header;
  }
  return { title: '', remark: '' };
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
