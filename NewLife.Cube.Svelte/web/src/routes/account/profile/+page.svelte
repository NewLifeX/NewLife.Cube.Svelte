<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { getApi } from '$lib/api';
  import { siteTitle } from '$lib/stores/app';
  import { user, fetchUserInfo } from '$lib/stores/user';
  import { toast } from '$lib/stores/toast';
  import { errorMessage } from '$lib/utils/form';
  import type { UserInfo } from '@newlifex/cube';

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

  let avatarInput: HTMLInputElement | null = $state(null);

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
  }

  onMount(async () => {
    loading = true;
    error = '';
    try {
      const res = await getApi().user.profile();
      applyUser(res?.data);
    } catch (e) {
      error = errorMessage(e, '资料加载失败');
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
      const res = await getApi().page.uploadFile('/Admin/User', file, { id: Number($user?.id ?? 0), title: '头像' });
      const path = (res?.data as { filePath?: string } | undefined)?.filePath;
      if (path) {
        avatarUrl = String(path);
        toast.success('头像已上传，保存后生效');
      } else {
        toast.error(res?.message || '上传失败');
      }
    } catch (e) {
      toast.error(errorMessage(e, '上传失败'));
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
      toast.success('资料已保存');
      applyUser(res?.data);
      await fetchUserInfo();
    } catch (e) {
      error = errorMessage(e, '保存失败');
      toast.error(error);
    } finally {
      saving = false;
    }
  }
</script>

<svelte:head>
  <title>个人资料 - {$siteTitle}</title>
</svelte:head>

<div class="mx-auto max-w-4xl">
  <div class="card">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-xl font-bold">个人资料</h2>
      <div class="flex gap-2">
        <button class="btn btn-outline btn-sm" onclick={() => goto('/')}>返回首页</button>
        <button class="btn btn-primary btn-sm" disabled={saving} onclick={save} data-testid="profile-save">{saving ? '保存中...' : '保存'}</button>
      </div>
    </div>

    {#if error}
      <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>
    {/if}

    {#if loading}
      <p class="py-12 text-center text-sm" style="color: var(--text-secondary)">正在加载资料…</p>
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
          <input class="input w-72" type="text" bind:value={avatarUrl} placeholder="头像地址" />
          <button class="btn btn-outline btn-sm" disabled={uploading} onclick={chooseAvatar}>{uploading ? '上传中...' : '上传头像'}</button>
          <input bind:this={avatarInput} type="file" accept="image/*" class="hidden" onchange={onAvatarFile} />
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">用户名</label>
          <input class="input" type="text" value={name} disabled />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">角色</label>
          <input class="input" type="text" value={roleName || '-'} disabled />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">昵称</label>
          <input class="input" type="text" bind:value={displayName} data-testid="profile-display-name" />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">性别</label>
          <select class="input" bind:value={sex}>
            <option value={0}>未知</option>
            <option value={1}>男</option>
            <option value={2}>女</option>
          </select>
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">邮箱</label>
          <input class="input" type="email" bind:value={mail} placeholder="请输入邮箱" />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">手机</label>
          <input class="input" type="tel" bind:value={mobile} placeholder="请输入手机号" />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">生日</label>
          <input class="input" type="date" bind:value={birthday} />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">注册时间</label>
          <input class="input" type="text" value={registerTime || '-'} disabled />
        </div>
        <div class="sm:col-span-2">
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">备注</label>
          <textarea class="input min-h-[80px]" bind:value={remark}></textarea>
        </div>
      </div>
    {/if}
  </div>
</div>
