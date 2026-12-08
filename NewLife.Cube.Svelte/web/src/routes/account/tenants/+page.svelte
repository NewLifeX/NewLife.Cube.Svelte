<script lang="ts">
  /**
   * 我的租户：当前登录用户加入的全部租户。
   *
   * 数据来自 GET /Auth/Tenants（只返回本人成员关系，包含停用关系与停用租户）。
   * 只对后端下发 canSwitch=true 且非当前租户的项显示切换按钮；切换成功后整页刷新，
   * 菜单与数据随租户变化。系统管理员当前不在管理后台时提供返回入口。
   */
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { siteTitle } from '#lib/stores/app.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { errorMessage } from '#lib/utils/form.ts';
  import { t } from '#lib/utils/i18n.ts';
  import { buildMemberEntryUrl } from '#lib/utils/tenantMember.ts';
  import {
    apiErrorMessage,
    canReturnToSystemConsole,
    canSwitchTenant,
    currentTenantLabel,
    fetchTenantMemberships,
    formatTenantTime,
    isTenantEnabled,
    switchTenant,
    tenantLabel,
    tenantStatusKey,
    type TenantMembershipResult,
  } from '#lib/utils/myTenants.ts';

  let loading = $state(true);
  let error = $state('');
  let actionError = $state('');
  let switchingId = $state<number | null>(null);
  let data = $state<TenantMembershipResult | null>(null);

  const items = $derived(data?.items ?? []);
  const inConsole = $derived((data?.currentTenantId ?? 0) === 0);
  const showConsole = $derived(data ? canReturnToSystemConsole(data) : false);

  /** 拉取本人全部租户关系 */
  async function load() {
    loading = true;
    error = '';
    actionError = '';
    try {
      data = await fetchTenantMemberships();
    } catch (e) {
      data = null;
      error = errorMessage(e, $t('资料加载失败'));
    } finally {
      loading = false;
    }
  }

  /** 切换租户；0=管理后台。成功后同步本地租户码并整页刷新，以更新菜单、租户头与数据 */
  async function handleSwitch(tenantId: number, tenantCode?: string) {
    if (!data || switchingId !== null) return;
    if (tenantId === data.currentTenantId) return;
    switchingId = tenantId;
    actionError = '';
    try {
      await switchTenant(tenantId, tenantCode);
      toast.success($t('切换成功'));
      if (typeof window !== 'undefined') window.location.reload();
      else await load();
    } catch (e) {
      actionError = apiErrorMessage(e, $t('切换失败'));
    } finally {
      switchingId = null;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<svelte:head>
  <title>{$t('我的租户')} - {$siteTitle}</title>
</svelte:head>

<div class="mx-auto max-w-5xl" data-testid="tenants-page">
  <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 class="text-xl font-bold">{$t('我的租户')}</h2>
      <p class="mt-1 text-sm" style="color: var(--text-secondary)">
        {$t('查看你加入的全部租户，包含停用与不可切换项')}
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <button class="btn btn-outline btn-sm" onclick={() => goto('/account/profile')}>{$t('个人资料')}</button>
      <button class="btn btn-outline btn-sm" disabled={loading || switchingId !== null} onclick={load}>{$t('刷新')}</button>
    </div>
  </div>

  {#if actionError}
    <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600" data-testid="tenant-action-error">
      {actionError}
    </div>
  {/if}

  {#if loading}
    <div class="card" data-testid="tenants-loading" aria-live="polite">
      <p class="py-10 text-center text-sm" style="color: var(--text-secondary)">{$t('正在加载租户…')}</p>
    </div>
  {:else if error}
    <div class="card" role="alert" data-testid="tenants-error">
      <h3 class="text-base font-semibold">{$t('资料加载失败')}</h3>
      <p class="mt-2 text-sm" style="color: var(--text-secondary)">{error}</p>
      <button class="btn btn-primary btn-sm mt-4" data-testid="tenants-retry" onclick={load}>{$t('重试')}</button>
    </div>
  {:else if data}
    {#if !data.enableTenant}
      <div class="card" data-testid="tenants-disabled">
        <h3 class="text-base font-semibold">{$t('未开启多租户')}</h3>
        <p class="mt-2 text-sm" style="color: var(--text-secondary)">
          {$t('联系管理员将你加入租户后即可在此查看')}
        </p>
      </div>
    {:else}
      <div class="card">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm" style="color: var(--text-secondary)">
            {$t('当前租户')}：
            <span class="font-semibold" style="color: var(--text)" data-testid="tenant-current">{currentTenantLabel(data)}</span>
          </p>
        </div>

        {#if items.length}
          <div class="overflow-x-auto">
            <table class="data-table" data-testid="tenants-table">
              <thead>
                <tr>
                  <th class="px-3 py-2">{$t('名称')}</th>
                  <th class="px-3 py-2">{$t('租户编码')}</th>
                  <th class="px-3 py-2">{$t('角色')}</th>
                  <th class="px-3 py-2">{$t('状态')}</th>
                  <th class="px-3 py-2">{$t('加入时间')}</th>
                  <th class="px-3 py-2 text-right">{$t('操作')}</th>
                </tr>
              </thead>
              <tbody>
                {#each items as item (item.tenantId)}
                  {@const current = item.isCurrent === true || item.tenantId === data.currentTenantId}
                  <tr class:row-disabled={!isTenantEnabled(item)} data-testid={`tenant-row-${item.tenantId}`}>
                    <td class="px-3 py-3">
                      <span class="font-medium">{tenantLabel(item)}</span>
                      {#if current}
                        <span class="tenant-tag" data-testid={`tenant-current-${item.tenantId}`}>{$t('当前租户')}</span>
                      {/if}
                    </td>
                    <td class="px-3 py-3">{item.code || '-'}</td>
                    <td class="px-3 py-3">{item.roleNames || '-'}</td>
                    <td class="px-3 py-3">
                      <span
                        class="tenant-status"
                        class:tenant-status-off={!isTenantEnabled(item)}
                        data-testid={`tenant-status-${item.tenantId}`}
                      >{$t(tenantStatusKey(item))}</span>
                    </td>
                    <td class="px-3 py-3">{formatTenantTime(item.joinTime)}</td>
                    <td class="px-3 py-3 text-right">
                      <!-- SPA-63r：所有租户行都提供成员管理入口，当前租户也不例外 -->
                      <button
                        type="button"
                        class="tenant-member-link"
                        data-testid={`tenant-members-${item.tenantId}`}
                        onclick={() => goto(buildMemberEntryUrl(item.tenantId))}
                      >{$t('成员管理')}</button>
                      {#if current}
                        <span class="tenant-muted">{$t('当前租户')}</span>
                      {:else if canSwitchTenant(item, data.currentTenantId)}
                        <button
                          type="button"
                          class="btn btn-primary btn-sm"
                          disabled={switchingId !== null}
                          data-testid={`tenant-switch-${item.tenantId}`}
                          onclick={() => handleSwitch(item.tenantId, item.code)}
                        >
                          {switchingId === item.tenantId ? $t('切换中...') : $t('切换租户')}
                        </button>
                      {:else}
                        <span class="tenant-muted" data-testid={`tenant-not-switchable-${item.tenantId}`}>{$t('不可切换')}</span>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <div class="py-10 text-center" data-testid="tenants-empty">
            <p class="text-sm font-medium">{$t('暂无租户')}</p>
            <p class="mt-1 text-xs" style="color: var(--text-secondary)">{$t('联系管理员将你加入租户后即可在此查看')}</p>
          </div>
        {/if}

        {#if data.isSystemAdmin}
          <div class="mt-5 border-t pt-4" style="border-color: var(--border)">
            {#if showConsole}
              <p class="mb-3 text-sm" style="color: var(--text-secondary)">
                {$t('系统管理员可返回管理后台，菜单与数据会随租户刷新')}
              </p>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={switchingId !== null}
                data-testid="tenant-system-console"
                onclick={() => handleSwitch(0)}
              >
                {switchingId === 0 ? $t('切换中...') : $t('返回管理后台')}
              </button>
            {:else if inConsole}
              <p class="text-sm" style="color: var(--text-secondary)" data-testid="tenant-in-console">
                {$t('当前位于管理后台')}
              </p>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .tenant-tag {
    display: inline-block;
    margin-inline-start: 8px;
    padding: 1px 7px;
    border-radius: 999px;
    background: rgba(22, 163, 74, 0.12);
    color: var(--success);
    font-size: 11px;
    line-height: 18px;
    white-space: nowrap;
  }
  .tenant-status {
    display: inline-block;
    padding: 1px 7px;
    border-radius: 999px;
    background: rgba(22, 163, 74, 0.12);
    color: var(--success);
    font-size: 11px;
    white-space: nowrap;
  }
  .tenant-status-off {
    background: var(--bg-secondary);
    color: var(--text-secondary);
  }
  .tenant-muted {
    font-size: 12px;
    color: var(--text-secondary);
  }
  .tenant-member-link {
    margin-inline-end: 10px;
    font-size: 12px;
    color: var(--primary);
    text-decoration: underline;
  }
  .tenant-member-link:hover {
    text-decoration: none;
  }
</style>