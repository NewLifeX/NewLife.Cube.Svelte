/**
 * 菜单搜索候选过滤。
 *
 * 后端 `/Cube/MenuTree` 下发 `searchable`，共享包类型暂未声明。
 * 只有显式 `searchable=false` 的菜单从搜索排除；未标记项（含隐藏菜单）沿用原有行为。
 */
import type { MenuItem } from '@newlifex/cube';
import { leafMenus } from './menu.ts';

/** 菜单树节点补充搜索开关（/Cube/MenuTree 已下发 searchable，共享包类型暂未声明） */
export type MenuItemWithSearchable = MenuItem & { searchable?: boolean };

/** 是否参与菜单搜索：仅显式 false 排除，未声明或 true 沿用原行为 */
export function isMenuSearchable(item: MenuItem | null | undefined): boolean {
  return !!item && (item as MenuItemWithSearchable).searchable !== false;
}

/** 普通菜单搜索候选：所有带地址菜单（保留隐藏菜单），剔除显式 searchable=false */
export function searchableLeafMenus(menus: MenuItem[]): MenuItemWithSearchable[] {
  return leafMenus(menus ?? []).filter(isMenuSearchable) as MenuItemWithSearchable[];
}

/** `~` 模式候选：一级菜单（保留原有范围），仅剔除显式 searchable=false */
export function searchableRootMenus(menus: MenuItem[]): MenuItemWithSearchable[] {
  return (menus ?? []).filter(isMenuSearchable) as MenuItemWithSearchable[];
}

/**
 * 菜单搜索结果。
 *
 * 关键字为空时取候选前 20 项；`~` 前缀只搜索一级菜单。
 * 名称、显示名、拼音全拼、拼音首字母任一包含关键字即命中，最多返回 50 项。
 *
 * @param menus 后端菜单树
 * @param keyword 搜索关键字；`~` 前缀表示只搜一级菜单
 * @param limit 关键字命中时的最大条数
 * @param previewLimit 空关键字时的预览条数
 * @returns 命中菜单
 */
export function searchMenuItems(
  menus: MenuItem[],
  keyword: string,
  limit = 50,
  previewLimit = 20,
): MenuItemWithSearchable[] {
  let text = String(keyword ?? '').trim().toLowerCase();
  // `~` 只看一级菜单
  const rootsOnly = text.startsWith('~');
  if (rootsOnly) text = text.slice(1).trim();
  const source = rootsOnly ? searchableRootMenus(menus) : searchableLeafMenus(menus);
  if (!text) return source.slice(0, previewLimit);
  return source
    .filter((item) =>
      [item.name, item.displayName, item.pinYin, item.initials]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(text),
    )
    .slice(0, limit);
}