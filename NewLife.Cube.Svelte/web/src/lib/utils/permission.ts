/**
 * 角色权限整菜单快捷操作（SPA-49r）。
 *
 * 权限树接口返回 `{ restricted, tree }`，节点形如
 * `{ id, name, displayName, flags: [{ value, name }], granted, children }`。
 * 这里只做位运算与批量策略，页面负责渲染与提交。
 *
 * 三种批量操作：
 * - 全部权限：该菜单所有可用权限位；
 * - 只读权限：只保留查看/导出这类只读位（按权限位名称识别，识别不到时退化为最小可用位）；
 * - 清空权限：置 0。
 *
 * 受限模式（租户管理员）只能改动自己拥有的权限位：后端 `PermissionTree` 在 restricted 时已把
 * `flags` 过滤成当前用户拥有的位，因此受限口径直接以「节点下发的 flags」为准（`owned=false` 时
 * 同样不动节点未下发的位），不需要节点额外携带 `owned`。
 */

/** 权限位 */
export interface PermissionFlagLike {
  /** 权限位值（1、2、4、8…） */
  value: number;
  /** 权限位名称（查看/新增/修改/删除…） */
  name?: string;
}

/** 权限树节点（页面与测试共用的最小形状） */
export interface PermissionNodeLike {
  /** 资源编号 */
  id: number;
  /** 资源名 */
  name: string;
  /** 显示名 */
  displayName?: string;
  /** 可用权限位 */
  flags?: PermissionFlagLike[];
  /** 已授权位 */
  granted?: number;
  /** 子节点 */
  children?: PermissionNodeLike[];
}

/** 批量操作类型 */
export type PermissionBatchAction = 'all' | 'readonly' | 'clear';

/** 只读位名称（大小写不敏感，命中任一即视为只读） */
const READONLY_NAMES = ['查看', '详情', '浏览', '导出', '打印', 'download', 'export', 'view', 'detail', 'read', 'print'];

/**
 * 节点可用权限位掩码。
 *
 * @param node 权限节点
 * @param owned 受限模式下自己拥有的位；为 undefined 表示不受限
 * @returns 可用位掩码
 */
export function availableMask(node: PermissionNodeLike | null | undefined, owned?: number): number {
  const flags = node?.flags ?? [];
  let mask = 0;
  for (const flag of flags) {
    const value = Number(flag?.value ?? 0);
    if (!Number.isFinite(value) || value <= 0) continue;
    if (owned !== undefined && (owned & value) !== value) continue;
    mask |= value;
  }
  return mask;
}

/** 列出一棵权限树的全部节点（先序） */export function flattenPermissionTree(tree: PermissionNodeLike[]): PermissionNodeLike[] {
  const out: PermissionNodeLike[] = [];
  const walk = (nodes: PermissionNodeLike[]) => {
    for (const node of nodes ?? []) {
      out.push(node);
      walk(node.children ?? []);
    }
  };
  walk(tree);
  return out;
}

/**
 * 只读位掩码：按权限位名称识别查看/导出类位。
 *
 * @param node 权限节点
 * @param owned 受限模式下自己拥有的位
 * @returns 只读位掩码；识别不到只读位时退化为最小位（1）
 */
export function readonlyMask(node: PermissionNodeLike | null | undefined, owned?: number): number {
  const flags = node?.flags ?? [];
  let mask = 0;
  for (const flag of flags) {
    const value = Number(flag?.value ?? 0);
    if (!Number.isFinite(value) || value <= 0) continue;
    if (owned !== undefined && (owned & value) !== value) continue;
    const name = String(flag.name ?? '').trim().toLowerCase();
    if (READONLY_NAMES.some((hit) => name.includes(hit.toLowerCase()))) mask |= value;
  }
  if (mask) return mask;
  // 识别不到只读位时按位序退化：最小的可用位最接近「查看」
  const available = availableMask(node, owned);
  return available & (available & -available);
}

/**
 * 计算节点在一次批量操作后的授权位。
 *
 * @param node 权限节点
 * @param action 批量操作
 * @param current 当前授权位
 * @param owned 受限模式下自己拥有的位
 * @returns 新的授权位；受限模式未下发的位保留原值
 */
export function applyPermissionAction(
  node: PermissionNodeLike,
  action: PermissionBatchAction,
  current: number,
  owned?: number,
): number {
  if (owned === undefined) {
    const available = availableMask(node);
    if (!available && action !== 'clear') return current;
    if (action === 'clear') return 0;
    return action === 'all' ? available : readonlyMask(node);
  }

  // 受限模式：只重算自己拥有的位，其余位原样保留（后端也会再按 owned 裁剪）
  const ownedHere = availableMask(node, owned);
  const locked = Number(current ?? 0) & ~ownedHere;
  if (action === 'clear') return locked;
  const target = action === 'all' ? ownedHere : readonlyMask(node, owned);
  return locked | target;
}

/**
 * 对整个权限树执行批量操作。
 *
 * @param tree 权限树
 * @param granted 现有授权表（资源编号 → 位）
 * @param action 批量操作
 * @param owned 受限模式下自己拥有的位
 * @returns 新的授权表（不修改入参）
 */
export function applyPermissionActionToTree(
  tree: PermissionNodeLike[],
  granted: Record<number, number>,
  action: PermissionBatchAction,
  owned?: number,
): Record<number, number> {
  const next: Record<number, number> = { ...granted };
  for (const node of flattenPermissionTree(tree)) {
    next[node.id] = applyPermissionAction(node, action, Number(granted[node.id] ?? 0), owned);
  }
  return next;
}

/**
 * 受限模式下不可改动的权限位掩码（用于页面给出说明）。
 *
 * @param node 权限节点
 * @param owned 自己拥有的位
 * @returns 不可改动的位
 */
export function lockedMask(node: PermissionNodeLike, owned: number): number {
  return availableMask(node) & ~owned;
}

/**
 * 权限保存串：`资源Id#权限位`，逗号分隔，只保留非零项。
 *
 * @param granted 授权表
 * @returns 保存串
 */
export function buildPermissionString(granted: Record<number, number>): string {
  return Object.keys(granted)
    .map(Number)
    .filter((id) => Number.isFinite(id) && Number(granted[id]) !== 0)
    .sort((a, b) => a - b)
    .map((id) => `${id}#${Number(granted[id])}`)
    .join(',');
}
