<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { getApi } from '#lib/api.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import { user, fetchUserInfo } from '#lib/stores/user.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { errorMessage } from '#lib/utils/form.ts';
  import type { UserInfo } from '@newlifex/cube';
  import { t } from '#lib/utils/i18n.ts';
  import {
    currentTenantLabel,
    fetchTenantMemberships,
    isTenantEnabled,
    tenantLabel,
    type TenantMembershipResult,
  } from '#lib/utils/myTenants.ts';

  let loading = $state(false);
  let saving = $state(false);
  let uploading = $state(false);
  let error = $state('');

  let name = $state('');
  let displayName = $state('');
  let roleName = $state('');
  let sex = $state(0);
  let mail = $state('');
  let mobile = $state('');
  let birthday = $state('');
  let avatarUrl = $state('');
  let remark = $state('');
  let registerTime = $state('');
  let logins = $state(0);
  let lastLogin = $state('');
  let lastLoginIP = $state('');
  let online = $state(false);

  let avatarInput: HTMLInputElement | null = $state(null);

  let tenantLoading = $state(false);
  let tenantError = $state('');
  let tenantData = $state<TenantMembershipResult | null>(null);

  function applyUser(info: UserInfo | null | undefined) {
    if (!info) return;
    name = info.name ?? '';
    displayName = info.displayName ?? '';
    roleName = info.roleName ?? '';
    sex = Number(info.sex ?? 0) || 0;
    mail = info.mail ?? '';
    mobile = info.mobile ?? '';
    birthday = info.birthday && !info.birthday.startsWith('0001') ? String(info.birthday).slice(0, 10) : '';
    avatarUrl = info.avatar ?? '';
    remark = info.remark ?? '';
    registerTime = info.registerTime && !info.registerTime.startsWith('0001') ? String(info.registerTime) : '';
    logins = Number(info.logins ?? 0) || 0;
    lastLogin = info.lastLogin && !String(info.lastLogin).startsWith('0001') ? String(info.lastLogin) : '';
    lastLoginIP = info.lastLoginIP ?? '';
    online = !!info.online;
  }

  /** 拉取全部租户成员关系，供个人中心摘要展示（包含停用与不可切换项） */
  async function loadTenants() {
    tenantLoading = true;
    tenantError = '';
    try {
      tenantData = await fetchTenantMemberships();
    } catch (e) {
      tenantData = null;
      tenantError = errorMessage(e, $t('资料加载失败'));
    } finally {
      tenantLoading = false;
    }
  }

  onMount(async () => {
    loading = true;
    error = '';
    void loadTenants();
    try {
      const res = await getApi().user.profile();
      applyUser(res?.data);
    } catch (e) {
      error = errorMessage(e, $t('资料加载失败'));
    } finally {
      loading = false;
    }
  });

  function chooseAvatar() {
    avatarInput?.click();
  }

  async function onAvatarFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    uploading = true;
    try {
      const res = await getApi().page.uploadFile('/Admin/User', file, { id: Number($user?.id ?? 0), title: $t('头像') });
      const path = (res?.data as { filePath?: string } | undefined)?.filePath;
      if (path) {
        avatarUrl = String(path);
        toast.success($t('头像已上传，保存后生效'));
      } else {
        toast.error(res?.message || $t('上传失败'));
      }
    } catch (e) {
      toast.error(errorMessage(e, $t('上传失败')));
    } finally {
      uploading = false;
    }
  }

  async function save() {
    saving = true;
    error = '';
    try {
      const res = await getApi().user.updateProfile({
        id: Number($user?.id ?? 0),
        displayName,
        sex,
        mail: mail || null,
        mobile: mobile || null,
        birthday: birthday || null,
        avatar: avatarUrl || null,
        remark: remark || null,
      });
      toast.success($t('资料已保存'));
      applyUser(res?.data);
      await fetchUserInfo();
    } catch (e) {
      error = errorMessage(e, $t('保存失败'));
      toast.error(error);
    } finally {
      saving = false;
    }
  }
</script>

<svelte:head>
  <title>{$t('个人资料')} - {$siteTitle}</title>
</svelte:head>

<div class="mx-auto max-w-4xl">
  <div class="card">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-xl font-bold">{$t('个人资料')}</h2>
      <div class="flex gap-2">
        <button class="btn btn-outline btn-sm" onclick={() => goto('/')}>{$t('返回首页')}</button>
        <button class="btn btn-primary btn-sm" disabled={saving} onclick={save} data-testid="profile-save">{saving ? $t('保存中...') : $t('保存')}</button>
      </div>
    </div>

    {#if error}
      <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>
    {/if}

    {#if loading}
      <p class="py-12 text-center text-sm" style="color: var(--text-secondary)">{$t('正在加载资料…')}</p>
    {:else}
      <div class="mb-5 flex flex-wrap items-center gap-4">
        <div class="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-indigo-600 text-xl font-semibold text-white">
          {#if avatarUrl}
            <img src={avatarUrl} alt="" class="h-16 w-16 object-cover" />
          {:else}
            {(displayName || name || 'U').charAt(0)}
          {/if}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="rounded-full px-2 py-0.5 text-[11px]" style="background: {online ? 'rgba(22,163,74,.12)' : 'var(--bg-secondary)'}; color: {online ? 'var(--success)' : 'var(--text-secondary)'}">
            {online ? $t('在线') : $t('离线')}
          </span>
          <span class="rounded-full px-2 py-0.5 text-[11px]" style="background: var(--bg-secondary); color: var(--text-secondary)">{$t('登录 {0} 次', logins)}</span>
          {#if lastLogin}<span class="text-[11px]" style="color: var(--text-secondary)">{$t('上次登录')} {lastLogin}</span>{/if}
          {#if lastLoginIP}<span class="text-[11px]" style="color: var(--text-secondary)">IP {lastLoginIP}</span>{/if}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <input class="input w-72" type="text" bind:value={avatarUrl} placeholder={$t('头像地址')} />
          <button class="btn btn-outline btn-sm" disabled={uploading} onclick={chooseAvatar}>{uploading ? $t('上传中...') : $t('上传头像')}</button>
          <input bind:this={avatarInput} type="file" accept="image/*" class="hidden" onchange={onAvatarFile} />
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('用户名')}</label>
          <input class="input" type="text" value={name} disabled />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('角色')}</label>
          <input class="input" type="text" value={roleName ? $t(roleName) : '-'} disabled />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('昵称')}</label>
          <input class="input" type="text" bind:value={displayName} data-testid="profile-display-name" />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('性别')}</label>
          <select class="input" bind:value={sex}>
            <option value={0}>{$t('未知')}</option>
            <option value={1}>{$t('男')}</option>
            <option value={2}>{$t('女')}</option>
          </select>
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('邮箱')}</label>
          <input class="input" type="email" bind:value={mail} placeholder={$t('请输入邮箱')} />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('手机')}</label>
          <input class="input" type="tel" bind:value={mobile} placeholder={$t('请输入手机号')} />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('生日')}</label>
          <input class="input" type="date" bind:value={birthday} />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('注册时间')}</label>
          <input class="input" type="text" value={registerTime || '-'} disabled />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('上次登录')}</label>
          <input class="input" type="text" value={lastLogin || '-'} disabled />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('登录 IP')}</label>
          <input class="input" type="text" value={lastLoginIP || '-'} disabled />
        </div>
        <div class="flex items-end">
          <a class="btn btn-outline btn-sm" href="/account/security">{$t('安全中心')}</a>
        </div>
        <div class="sm:col-span-2">
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('备注')}</label>
          <textarea class="input min-h-[80px]" bind:value={remark}></textarea>
        </div>
      </div>

      {#if tenantLoading || tenantError || tenantData?.enableTenant}
        <section class="mt-6 border-t pt-5" style="border-color: var(--border)" data-testid="profile-tenants">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-base font-semibold">{$t('我的租户')}</h3>
            {#if tenantData?.enableTenant}
              <a class="text-sm font-medium" style="color: var(--primary)" href="/account/tenants">{$t('查看全部')}</a>
            {/if}
          </div>

          {#if tenantLoading}
            <p class="text-sm" style="color: var(--text-secondary)" data-testid="profile-tenants-loading">{$t('正在加载租户…')}</p>
          {:else if tenantError}
            <div role="alert" class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600" data-testid="profile-tenants-error">
              <span>{$t('资料加载失败')}：{tenantError}</span>
              <button type="button" class="btn btn-outline btn-sm" onclick={loadTenants}>{$t('重试')}</button>
            </div>
          {:else if tenantData?.enableTenant}
            <p class="mb-2 text-sm" style="color: var(--text-secondary)">
              {$t('当前租户')}：
              <span class="font-semibold" style="color: var(--text)" data-testid="profile-current-tenant">{currentTenantLabel(tenantData)}</span>
            </p>
            {#if tenantData.items.length}
              <div class="flex flex-wrap gap-2">
                {#each tenantData.items as item (item.tenantId)}
                  {@const current = item.isCurrent === true || item.tenantId === tenantData.currentTenantId}
                  <span
                    class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs"
                    style="border-color: var(--border); background: {current ? 'rgba(22, 163, 74, 0.1)' : 'var(--bg-secondary)'}"
                    data-testid={`profile-tenant-${item.tenantId}`}
                  >
                    <span>{tenantLabel(item)}</span>
                    {#if current}<span style="color: var(--success)">{$t('当前租户')}</span>{/if}
                    {#if !isTenantEnabled(item)}<span style="color: var(--warning)">{$t('已停用')}</span>{/if}
                  </span>
                {/each}
              </div>
            {:else}
              <p class="text-sm" style="color: var(--text-secondary)" data-testid="profile-tenants-empty">{$t('暂无租户')}</p>
            {/if}
          {/if}
        </section>
      {/if}
    {/if}
  </div>
</div>
