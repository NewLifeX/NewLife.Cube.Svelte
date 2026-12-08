<script lang="ts">
  /**
   * 租户成员管理页（SPA-63r）。
   *
   * 入口：租户列表行「成员管理」→ `/admin/tenantuser/manage?tenantId=…`。
   * 页面按用户模糊搜索后加入成员，支持启用/停用与移除；租户管理员与本人关系按后端规则保护。
   */
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { siteTitle } from '#lib/stores/app.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { user } from '#lib/stores/user.ts';
  import { t } from '#lib/utils/i18n.ts';
  import { apiErrorMessage } from '#lib/utils/myTenants.ts';
  import UserSearchSelect from '#lib/components/UserSearchSelect.svelte';
  import {
    addTenantMember,
    canLoadMembers,
    fetchTenantMembers,
    memberGuard,
    readMemberTenantId,
    removeTenantMember,
    toggleTenantMember,
    type TenantMember,
  } from '#lib/utils/tenantMember.ts';

  let members: TenantMember[] = $state([]);
  let loading = $state(false);
  let acting = $state(false);
  let error = $state('');
  let keyword = $state('');
  let userId: number | undefined = $state(undefined);

  /** 租户由 URL 固定；成员页必须带 tenantId，否则后端会拒绝加载 */
  const tenantId = $derived(readMemberTenantId(page.url));
  /** 顶部 tab 无参数进入时不发请求，直接提示从租户页进入 */
  const loadable = $derived(canLoadMembers(tenantId));
  const selfId = $derived(Number($user?.id ?? 0) || 0);

  const filtered = $derived.by(() => {
    const text = keyword.trim().toLowerCase();
    if (!text) return members;
    return members.filter((row) => `${row.userName} ${row.roleNames}`.toLowerCase().includes(text));
  });

  function guardOf(row: TenantMember): 'admin' | 'self' | null {
    return memberGuard(row, 0, selfId);
  }

  async function load() {
    if (!canLoadMembers(tenantId)) {
      members = [];
      error = '';
      loading = false;
      return;
    }
    loading = true;
    error = '';
    try {
      members = await fetchTenantMembers(tenantId);
    } catch (e) {
      members = [];
      error = apiErrorMessage(e, $t('成员加载失败'));
    } finally {
      loading = false;
    }
  }

  async function addMember() {
    if (acting) return;
    if (!userId) {
      toast.warning($t('请选择用户'));
      return;
    }
    acting = true;
    try {
      await addTenantMember(tenantId, userId, []);
      toast.success($t('已加入成员'));
      userId = undefined;
      await load();
    } catch (e) {
      toast.error(apiErrorMessage(e, $t('加入失败')));
    } finally {
      acting = false;
    }
  }

  async function toggleMember(row: TenantMember) {
    if (acting) return;
    if (guardOf(row) === 'admin' && row.enable) return;
    acting = true;
    try {
      await toggleTenantMember(row.id, !row.enable);
      await load();
    } catch (e) {
      toast.error(apiErrorMessage(e, $t('操作失败')));
    } finally {
      acting = false;
    }
  }

  async function removeMember(row: TenantMember) {
    if (acting || guardOf(row)) return;
    acting = true;
    try {
      await removeTenantMember(row.id);
      toast.success($t('已移除成员'));
      await load();
    } catch (e) {
      toast.error(apiErrorMessage(e, $t('移除失败')));
    } finally {
      acting = false;
    }
  }

  onMount(() => {
    void load();
  });

  // 同一页面切换 tenantId（前进/后退）时重新加载
  $effect(() => {
    void tenantId;
    void load();
  });
</script>

<svelte:head>
  <title>{$t('成员管理')} - {$siteTitle}</title>
</svelte:head>

<div class="mx-auto max-w-5xl" data-testid="tenant-member-page">
  <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 class="text-xl font-bold">{$t('成员管理')}</h2>
      <p class="mt-1 text-sm" style="color: var(--text-secondary)">
        {$t('按用户模糊搜索后加入，支持启用、停用与移除')}
        {#if tenantId > 0}<span class="ml-2">{$t('租户')} #{tenantId}</span>{/if}
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <button class="btn btn-outline btn-sm" onclick={() => goto('/account/tenants')}>{$t('我的租户')}</button>
      <button class="btn btn-outline btn-sm" disabled={loading} onclick={load}>{$t('刷新')}</button>
    </div>
  </div>

  <div class="card mb-3 flex flex-wrap items-end gap-3" data-testid="member-add">
    <div class="min-w-[240px] flex-1">
      <label class="mb-1 block text-xs" style="color: var(--text-secondary)" for="member-user">{$t('用户')}</label>
      <UserSearchSelect id="member-user" bind:value={userId} placeholder={$t('请输入用户名')} testId="member-user" />
    </div>
    <div class="min-w-[120px]">
      <label class="mb-1 block text-xs" style="color: var(--text-secondary)" for="member-tenant">{$t('租户')}</label>
      <input id="member-tenant" class="input" type="text" readonly value={tenantId > 0 ? `#${tenantId}` : ''} data-testid="member-tenant" />
    </div>
    <button class="btn btn-primary btn-sm" disabled={acting || !userId || !loadable} data-testid="member-add-submit" onclick={addMember}>
      {acting ? $t('处理中...') : $t('加入成员')}
    </button>
  </div>

  {#if !loadable}
    <div class="card mb-3" role="status" data-testid="member-need-tenant">
      <p class="text-sm font-medium">{$t('请从租户页面进入成员管理')}</p>
      <p class="mt-1 text-xs" style="color: var(--text-secondary)">
        {$t('成员列表按租户隔离，请先在「我的租户」中选择一个租户再进入。')}
      </p>
      <button class="btn btn-primary btn-sm mt-3" onclick={() => goto('/account/tenants')}>{$t('我的租户')}</button>
    </div>
  {/if}

  {#if error}
    <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>
  {/if}

  <div class="card p-0">
    <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2" style="border-color: var(--border)">
      <input class="input max-w-xs py-1.5 text-xs" bind:value={keyword} placeholder={$t('搜索成员')} data-testid="member-filter" />
      <span class="ml-auto text-[11px]" style="color: var(--text-secondary)">{$t('共 {0} 位成员', members.length)}</span>
    </div>
    {#if loading}
      <p class="py-12 text-center text-sm" style="color: var(--text-secondary)">{$t('加载中…')}</p>
    {:else if filtered.length === 0}
      <p class="py-12 text-center text-sm" style="color: var(--text-secondary)" data-testid="member-empty">{$t('暂无数据')}</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="data-table" data-testid="member-table">
          <thead>
            <tr>
              <th class="px-3 py-2">{$t('用户')}</th>
              <th class="px-3 py-2">{$t('角色')}</th>
              <th class="px-3 py-2">{$t('状态')}</th>
              <th class="px-3 py-2">{$t('加入时间')}</th>
              <th class="px-3 py-2 text-right">{$t('操作')}</th>
            </tr>
          </thead>
          <tbody>
            {#each filtered as row (row.id)}
              {@const guard = guardOf(row)}
              <tr data-testid={`member-row-${row.id}`}>
                <td class="px-3 py-2">{row.userName || `#${row.userId}`}</td>
                <td class="px-3 py-2">{row.roleNames || '-'}</td>
                <td class="px-3 py-2">{$t(row.enable ? '启用' : '停用')}</td>
                <td class="px-3 py-2">{row.joinTime}</td>
                <td class="px-3 py-2 text-right">
                  {#if guard === 'admin' && row.enable}
                    <span class="text-xs" style="color: var(--text-secondary)">{$t('租户管理员不可移除')}</span>
                  {:else if guard}
                    <span class="text-xs" style="color: var(--text-secondary)">{$t('当前用户')}</span>
                  {:else}
                    <button type="button" class="text-xs" style="color: var(--primary)" disabled={acting} onclick={() => toggleMember(row)}>
                      {$t(row.enable ? '停用' : '启用')}
                    </button>
                    <button type="button" class="ml-2 text-xs" style="color: var(--danger)" disabled={acting} onclick={() => removeMember(row)}>
                      {$t('移除')}
                    </button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>
