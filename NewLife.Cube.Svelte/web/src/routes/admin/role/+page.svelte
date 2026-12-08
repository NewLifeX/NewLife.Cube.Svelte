<script lang="ts">
  /**
   * 角色权限树：菜单树 + 六个权限位，保存为 `资源Id#权限位` 字符串。
   *
   * 端点：GET /Admin/Role/PermissionTree?roleId=、POST /Admin/Role/SavePermission。
   * 角色列表复用通用实体接口 `/Admin/Role`。
   */
  import { onMount } from 'svelte';
  import { t } from '#lib/utils/i18n.ts';
  import { getApi } from '#lib/api.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { user } from '#lib/stores/user.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import StatePage from '#lib/components/StatePage.svelte';
  import {
    applyPermissionActionToTree,
    availableMask,
    buildPermissionString,
    lockedMask,
    type PermissionBatchAction,
  } from '#lib/utils/permission.ts';

  interface PermissionFlag {
    value: number;
    name: string;
  }
  interface PermissionNode {
    id: number;
    name: string;
    displayName?: string;
    flags: PermissionFlag[];
    granted: number;
    children: PermissionNode[];
  }

  interface RoleRow {
    Id?: number;
    id?: number;
    Name?: string;
    name?: string;
    DisplayName?: string;
    displayName?: string;
    Enable?: boolean;
    enable?: boolean;
  }

  let roles: RoleRow[] = $state([]);
  let roleId = $state(0);
  let tree: PermissionNode[] = $state([]);
  let granted: Record<number, number> = $state({});
  let loading = $state(false);
  let saving = $state(false);
  let error = $state('');
  let keyword = $state('');
  let expanded: Set<number> = $state(new Set());
  /** SPA-49r：受限模式（租户管理员）只能改动自己拥有的权限位 */
  let restricted = $state(false);
  /** 受限模式下当前用户自己拥有的权限位（各菜单取并集，用于兜底与说明） */
  let owned = $state(0);

  const roleLabel = (role: RoleRow) => role.displayName || role.DisplayName || role.name || role.Name || `#${role.id ?? role.Id}`;

  const flat = $derived.by(() => {
    const out: Array<{ node: PermissionNode; depth: number }> = [];
    const text = keyword.trim().toLowerCase();
    const walk = (nodes: PermissionNode[], depth: number, force: boolean) => {
      for (const node of nodes) {
        const self = !text || force || `${node.name} ${node.displayName ?? ''}`.toLowerCase().includes(text);
        const children = node.children ?? [];
        if (!text || self) out.push({ node, depth });
        if ((force || expanded.has(node.id) || !!text) && children.length) walk(children, depth + (self ? 1 : 0), force || self);
      }
    };
    walk(tree, 0, false);
    return out;
  });

  const allNodes = $derived.by(() => {
    const out: PermissionNode[] = [];
    const walk = (nodes: PermissionNode[]) => {
      for (const node of nodes) {
        out.push(node);
        walk(node.children ?? []);
      }
    };
    walk(tree);
    return out;
  });

  /** 权限位列头：汇总所有节点出现的权限位，避免只取首个节点导致列缺失 */
  const headerFlags = $derived.by(() => {
    const map = new Map<number, PermissionFlag>();
    for (const node of allNodes) {
      for (const flag of node.flags ?? []) {
        if (!map.has(flag.value)) map.set(flag.value, flag);
      }
    }
    return [...map.values()].sort((a, b) => a.value - b.value);
  });

  const changed = $derived(allNodes.some((node) => (granted[node.id] ?? 0) !== node.granted));

  async function loadRoles() {
    try {
      const res = await getApi().page.getList<RoleRow>('/Admin/Role', { pageIndex: 1, pageSize: 1000 });
      roles = (res?.data as RoleRow[]) ?? [];
      const first = roles[0];
      if (first) {
        roleId = Number(first.id ?? first.Id ?? 0);
        await loadTree();
      }
    } catch (e) {
      error = e instanceof Error ? e.message : $t('角色加载失败');
    }
  }

  async function loadTree() {
    if (!roleId) return;
    loading = true;
    error = '';
    try {
      const res = await getApi().client.get('/Admin/Role/PermissionTree', { params: { roleId } });
      const data = (res?.data?.data ?? {}) as { tree?: PermissionNode[]; restricted?: boolean };
      tree = data.tree ?? [];
      restricted = data.restricted === true;
      // 受限模式后端只下发自己拥有的权限位，这里汇总成兜底掩码
      owned = restricted ? tree.reduce((sum, node) => sum | availableMask(node), 0) : 0;
      const next: Record<number, number> = {};
      const walk = (nodes: PermissionNode[]) => {
        for (const node of nodes) {
          next[node.id] = Number(node.granted ?? 0);
          walk(node.children ?? []);
        }
      };
      walk(tree);
      granted = next;
      expanded = new Set(tree.map((node) => node.id));
    } catch (e) {
      error = e instanceof Error ? e.message : $t('权限树加载失败');
      tree = [];
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadRoles();
  });

  function toggleExpand(id: number) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded = next;
  }

  function hasFlag(node: PermissionNode, value: number): boolean {
    return ((granted[node.id] ?? 0) & value) === value;
  }

  function toggleFlag(node: PermissionNode, value: number) {
    // 受限模式：后端未下发的位不在 flags 里，这里只拦截已越界的位组合
    const current = granted[node.id] ?? 0;
    granted = { ...granted, [node.id]: current ^ value };
  }

  function toggleAll(node: PermissionNode, event: Event) {
    const checked = (event.currentTarget as HTMLInputElement).checked;
    const mask = availableMask(node, restricted ? owned : undefined);
    const current = granted[node.id] ?? 0;
    // 受限模式保留自己没有的位
    granted = { ...granted, [node.id]: checked ? current | mask : current & ~mask };
  }

  function expandAll(open: boolean) {
    expanded = open ? new Set(allNodes.map((node) => node.id)) : new Set();
  }

  async function save() {
    if (!roleId || saving) return;
    saving = true;
    try {
      const permission = buildPermissionString(granted);
      await getApi().client.post('/Admin/Role/SavePermission', { roleId, permission });
      toast.success($t('保存成功'));
      await loadTree();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('保存失败'));
    } finally {
      saving = false;
    }
  }

  function display(node: PermissionNode): string {
    return node.displayName || node.name;
  }

  /** SPA-49r：整菜单批量操作（全部 / 只读 / 清空）。受限模式只动自己拥有的位 */
  function applyBatch(action: PermissionBatchAction) {
    if (!tree.length) return;
    granted = applyPermissionActionToTree(tree, granted, action, restricted ? owned : undefined);
  }

  /** 受限模式下该节点是否还有不可改动的权限位（用于行内提示） */
  function hasLocked(node: PermissionNode): boolean {
    return restricted && lockedMask(node, owned) !== 0;
  }
</script>

<svelte:head>
  <title>{$t('角色权限')} - {$siteTitle}</title>
</svelte:head>

<div class="admin-page">
  <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1 class="text-xl font-bold">{$t('角色权限')}</h1>
      <p class="mt-1 text-xs" style="color: var(--text-secondary)">{$t('权限树')} · 0x01 ~ 0x20</p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <select class="input w-52" value={roleId} onchange={(event) => { roleId = Number((event.currentTarget as HTMLSelectElement).value); void loadTree(); }}>
        {#each roles as role (role.id ?? role.Id)}
          <option value={role.id ?? role.Id}>{roleLabel(role)}</option>
        {/each}
      </select>
      <button type="button" class="btn btn-outline btn-sm" onclick={() => loadTree()}>{$t('刷新')}</button>
      <button type="button" class="btn btn-primary btn-sm" disabled={saving || !changed} onclick={save} data-testid="permission-save">
        {saving ? $t('保存中...') : $t('保存权限')}
      </button>
    </div>
  </div>

      {#if error}
        <StatePage status="500" message={error} compact actionText={$t('重试')} onAction={() => loadRoles()} />
      {:else}
        {#if restricted}
          <div class="role-restricted" role="status" data-testid="permission-restricted">
            {$t('当前为受限模式：只能授予自己拥有的权限位，其它权限位保持原状')}
          </div>
        {/if}
        <div class="card p-0">
          <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2" style="border-color: var(--border)">
            <input class="input max-w-xs py-1.5 text-xs" bind:value={keyword} placeholder={$t('搜索菜单')} />
            <button type="button" class="text-xs underline" onclick={() => expandAll(true)}>{$t('全部')}</button>
            <button type="button" class="text-xs underline" onclick={() => expandAll(false)}>{$t('收起')}</button>
            <!-- SPA-49r：整菜单快捷操作 -->
            <span class="ml-2 flex flex-wrap items-center gap-1">
              <button type="button" class="btn btn-outline btn-sm" disabled={!tree.length} data-testid="permission-all" onclick={() => applyBatch('all')}>{$t('全部权限')}</button>
              <button type="button" class="btn btn-outline btn-sm" disabled={!tree.length} data-testid="permission-readonly" onclick={() => applyBatch('readonly')}>{$t('只读权限')}</button>
              <button type="button" class="btn btn-outline btn-sm" disabled={!tree.length} data-testid="permission-clear" onclick={() => applyBatch('clear')}>{$t('清空权限')}</button>
            </span>
            <span class="ml-auto text-[11px]" style="color: var(--text-secondary)">
              {$t('已选择')} {allNodes.filter((node) => (granted[node.id] ?? 0) !== 0).length} / {allNodes.length}
              {#if changed}<span style="color: var(--warning)"> · {$t('未保存')}</span>{/if}
            </span>
          </div>

      {#if loading}
        <p class="py-12 text-center text-sm" style="color: var(--text-secondary)">{$t('加载中…')}</p>
      {:else if flat.length === 0}
        <p class="py-12 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
      {:else}
        <div class="overflow-auto">
          <table class="data-table" style="min-width: 760px">
            <thead>
              <tr>
                <th class="px-3 py-2">{$t('菜单')}</th>
                {#each headerFlags as flag (flag.value)}
                  <th class="px-2 py-2 text-center" style="width: 72px" title={'0x0' + flag.value.toString(16)}>{flag.name}</th>
                {/each}
                <th class="px-2 py-2 text-center" style="width: 64px">{$t('全部')}</th>
              </tr>
            </thead>
            <tbody>
              {#each flat as row (row.node.id)}
                {@const node = row.node}
                {@const mask = granted[node.id] ?? 0}
                {@const allMask = (node.flags ?? []).reduce((sum, flag) => sum | flag.value, 0)}
                <tr>
                  <td class="px-3 py-1.5">
                    <span class="inline-flex items-center gap-1" style="padding-inline-start: {row.depth * 16}px">
                      {#if (node.children ?? []).length}
                        <button type="button" class="w-4 text-xs" aria-label={$t('展开/折叠')} onclick={() => toggleExpand(node.id)}>{expanded.has(node.id) ? '▾' : '▸'}</button>
                      {:else}
                        <span class="w-4"></span>
                      {/if}
                      <span class="text-xs font-medium">{display(node)}</span>
                      <span class="text-[10px]" style="color: var(--text-secondary)">{node.name}</span>
                      {#if mask === 0}
                        <span class="text-[10px]" style="color: var(--text-secondary)">· {$t('未授权')}</span>
                      {/if}
                      {#if hasLocked(node)}
                        <span class="text-[10px]" style="color: var(--warning)" title={$t('只能授予自己拥有的权限位')}>· {$t('部分位受限')}</span>
                      {/if}
                    </span>
                  </td>
                  {#each headerFlags as flag (flag.value)}
                    {@const editable = (node.flags ?? []).some((item) => item.value === flag.value)}
                    <td class="px-2 py-1.5 text-center">
                      {#if editable}
                        <input
                          type="checkbox"
                          checked={hasFlag(node, flag.value)}
                          aria-label="{display(node)} {flag.name}"
                          onchange={() => toggleFlag(node, flag.value)}
                        />
                      {:else if restricted && (granted[node.id] ?? 0) & flag.value}
                        <!-- 受限模式下自己没有的位不显示开关，但保留既有授权 -->
                        <span class="text-[10px]" style="color: var(--text-secondary)" title={$t('只能授予自己拥有的权限位')}>🔒</span>
                      {:else}
                        <span class="text-[10px]" style="color: var(--text-secondary)">—</span>
                      {/if}
                    </td>
                  {/each}
                  <td class="px-2 py-1.5 text-center">
                    {#if (node.flags ?? []).length}
                      <input
                        type="checkbox"
                        checked={allMask !== 0 && (mask & allMask) === allMask}
                        aria-label="{display(node)} {$t('全部')}"
                        onchange={(event) => toggleAll(node, event)}
                      />
                    {:else}
                      <span class="text-[10px]" style="color: var(--text-secondary)" title="{$t('菜单')}">—</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .admin-page {
    max-width: 1180px;
  }
  .role-restricted {
    margin-bottom: 10px;
    border: 1px solid var(--warning);
    border-radius: 6px;
    background: rgba(245, 158, 11, 0.1);
    padding: 6px 10px;
    font-size: 12px;
    color: var(--warning);
  }
</style>
