<script lang="ts">
  /**
   * 用户信息区：头像、昵称、角色、工作台、个人中心、安全中心、租户切换与退出。
   */
  import { goto } from '$app/navigation';
  import { t } from '#lib/utils/i18n.ts';
  import { layoutMode, setLayout } from '#lib/stores/app.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { avatar, displayName, logout, switchTenant, tenants, user } from '#lib/stores/user.ts';

  let open = $state(false);
  let switching = $state(false);

  const roleName = $derived($user?.roleName || '');
  const currentTenant = $derived.by(() => {
    if (!$user?.enableTenant) return '';
    const name = $user?.tenantName || $user?.tenantCode || ($user.tenantId ? `#${$user.tenantId}` : '');
    return name || $t('管理后台');
  });

  /** 切换目标：保留后端下发的可切换租户；系统管理员不在后台时额外提供「管理后台」返回项 */
  const switchTargets = $derived.by(() => {
    const list = [...$tenants];
    if ($user?.isSystemAdmin && Number($user?.tenantId ?? 0) !== 0 && !list.some((item) => item.id === 0)) {
      list.unshift({ id: 0, name: $t('管理后台') });
    }
    return list;
  });

  const layouts = [
    { key: 'side', label: $t('左右布局') },
    { key: 'top', label: $t('上下布局') },
    { key: 'mix', label: $t('混合布局') },
  ] as const;

  async function handleTenant(tenantId: number) {
    if (switching) return;
    switching = true;
    open = false;
    try {
      const result = await switchTenant(tenantId);
      if (result.ok) window.location.reload();
      else toast.error(result.message || $t('切换失败'));
    } finally {
      switching = false;
    }
  }

  async function handleLogout() {
    open = false;
    await logout();
    await goto('/login');
  }

  function navigate(href: string) {
    open = false;
    void goto(href);
  }
</script>

<div class="relative">
  <button
    type="button"
    class="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800"
    onclick={() => (open = !open)}
    data-testid="user-menu"
    aria-haspopup="menu"
    aria-expanded={open}
  >
    <span class="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-indigo-600 text-xs font-semibold text-white">
      {#if $avatar}
        <img src={$avatar} alt="" class="h-8 w-8 object-cover" />
      {:else}
        {($displayName || 'U').charAt(0)}
      {/if}
    </span>
    <span class="hidden text-left sm:block">
      <span class="block max-w-32 truncate text-sm font-medium leading-4">{$displayName}</span>
      {#if roleName}
        <span class="block max-w-32 truncate text-[11px] leading-4" style="color: var(--text-secondary)">{$t(roleName)}</span>
      {/if}
    </span>
    <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
  </button>

  {#if open}
    <button type="button" class="fixed inset-0 z-40 cursor-default" aria-label={$t('关闭')} onclick={() => (open = false)}></button>
    <div class="user-pop" role="menu" data-testid="user-panel">
      <div class="user-head">
        <span class="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-indigo-600 text-sm font-semibold text-white">
          {#if $avatar}
            <img src={$avatar} alt="" class="h-10 w-10 object-cover" />
          {:else}
            {($displayName || 'U').charAt(0)}
          {/if}
        </span>
        <div class="min-w-0">
          <p class="truncate text-sm font-semibold">{$displayName}</p>
          <p class="truncate text-xs" style="color: var(--text-secondary)">{roleName ? $t(roleName) : $user?.name || ''}</p>
          {#if currentTenant}
            <p class="mt-0.5 truncate text-[11px]" style="color: var(--primary)">{$t('租户')}：{currentTenant}</p>
          {/if}
        </div>
      </div>

      <div class="user-group">
        <button type="button" class="user-item" onclick={() => navigate('/')}>{$t('工作台')}</button>
        <button type="button" class="user-item" onclick={() => navigate('/account/profile')}>{$t('个人资料')}</button>
        <button type="button" class="user-item" onclick={() => navigate('/account/security')}>{$t('安全中心')}</button>
        <button type="button" class="user-item" onclick={() => navigate('/notify')}>{$t('消息中心')}</button>
      </div>

      <div class="user-group">
        <p class="user-group-title">{$t('布局')}</p>
        <div class="layout-row">
          {#each layouts as item (item.key)}
            <button
              type="button"
              class="layout-btn"
              class:layout-btn-active={$layoutMode === item.key}
              onclick={() => setLayout(item.key)}
            >{$t(item.label)}</button>
          {/each}
        </div>
      </div>

      {#if switchTargets.length}
        <div class="user-group">
          <p class="user-group-title">{$t('切换租户')}</p>
          {#each switchTargets as tenant (tenant.id)}
            <button
              type="button"
              class="user-item flex items-center justify-between gap-2"
              disabled={switching}
              data-testid={`user-tenant-${tenant.id}`}
              onclick={() => handleTenant(tenant.id)}
            >
              <span class="truncate">{tenant.name || tenant.code || `#${tenant.id}`}</span>
              <span class="text-[11px]" style="color: var(--text-secondary)">{tenant.id === 0 ? $t('管理后台') : $t('租户')}</span>
            </button>
          {/each}
        </div>
      {/if}

      <div class="user-group">
        <button type="button" class="user-item user-danger" onclick={handleLogout}>{$t('退出登录')}</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .user-pop {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 50;
    margin-top: 4px;
    width: 250px;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
    box-shadow: 0 20px 48px rgba(15, 23, 42, 0.18);
  }
  .user-head {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 12px 12px 10px;
    border-bottom: 1px solid var(--border);
  }
  .user-group {
    padding: 4px 0;
    border-bottom: 1px solid var(--border);
  }
  .user-group:last-child {
    border-bottom: 0;
  }
  .user-group-title {
    padding: 4px 12px;
    font-size: 11px;
    color: var(--text-secondary);
  }
  .user-item {
    display: block;
    width: 100%;
    padding: 7px 12px;
    text-align: left;
    font-size: 13px;
  }
  .user-item:hover {
    background: var(--bg-secondary);
  }
  .user-danger {
    color: #dc2626;
  }
  .layout-row {
    display: flex;
    gap: 4px;
    padding: 2px 12px 6px;
  }
  .layout-btn {
    flex: 1;
    padding: 5px 4px;
    border: 1px solid var(--border);
    border-radius: 5px;
    font-size: 11px;
    color: var(--text-secondary);
  }
  .layout-btn-active {
    border-color: var(--primary);
    background: rgba(99, 102, 241, 0.1);
    color: var(--primary);
    font-weight: 600;
  }
</style>
