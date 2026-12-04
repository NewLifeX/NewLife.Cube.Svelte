<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount, onDestroy } from 'svelte';
  import { page } from '$app/state';
  import { getApi } from '#lib/api.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import { t } from '#lib/utils/i18n.ts';

  let linking = $state(false);
  let linkResult = $state<{ success: boolean; title: string; subtitle: string } | null>(null);
  let channel = $state<'mail' | 'sms'>('mail');
  let account = $state('');
  let code = $state('');
  let sending = $state(false);
  let activating = $state(false);
  let countdown = $state(0);
  let message = $state('');
  let success = $state(false);

  let timer: ReturnType<typeof setInterval> | null = null;

  onMount(async () => {
    const token = page.url.searchParams.get('token') ?? '';
    const queryAccount = page.url.searchParams.get('account') ?? page.url.searchParams.get('user') ?? '';
    account = queryAccount;
    if (token && queryAccount) await activateByLink(token, queryAccount);
  });

  onDestroy(() => {
    if (timer) clearInterval(timer);
  });

  async function activateByLink(token: string, target: string) {
    linking = true;
    try {
      const res = await getApi().user.activateByLink(token, target);
      const ok = !!res?.data?.activated;
      linkResult = {
        success: ok,
        title: ok ? $t('激活成功') : $t('激活失败'),
        subtitle: ok ? $t('账号已激活，请使用新账号登录') : res?.message || $t('激活链接无效或已过期'),
      };
    } catch (e) {
      linkResult = {
        success: false,
        title: $t('激活失败'),
        subtitle: e instanceof Error ? e.message : $t('激活链接无效或已过期'),
      };
    } finally {
      linking = false;
    }
  }

  async function activate(event: Event) {
    event.preventDefault();
    if (!account || !code) {
      message = $t('请填写邮箱/手机号与验证码');
      success = false;
      return;
    }
    activating = true;
    message = '';
    try {
      const res = await getApi().user.activateByCode({ channel, account, code });
      success = !!res?.data?.activated;
      message = success ? $t('激活成功，请使用该账号登录') : res?.message || $t('激活失败');
      if (success) await goto('/login', { replace: true });
    } catch (e) {
      success = false;
      message = e instanceof Error ? e.message : $t('激活失败');
    } finally {
      activating = false;
    }
  }

  async function resend() {
    if (!account) {
      message = $t('请输入邮箱或手机号');
      success = false;
      return;
    }
    sending = true;
    try {
      await getApi().user.sendActivateCode(channel, account);
      countdown = 60;
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        countdown -= 1;
        if (countdown <= 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      }, 1000);
    } catch (e) {
      message = e instanceof Error ? e.message : $t('发送失败');
      success = false;
    } finally {
      sending = false;
    }
  }
</script>

<svelte:head>
  <title>{$t('账号激活')} - {$siteTitle}</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center px-4" style="background: var(--bg-secondary)">
  <div class="w-full max-w-md">
    <div class="card">
      <div class="mb-4 text-center">
        <h1 class="text-2xl font-bold">{$t('账号激活')}</h1>
        <p class="mt-1 text-sm" style="color: var(--text-secondary)">{$siteTitle}</p>
      </div>

      {#if linking}
        <p class="py-8 text-center text-sm" style="color: var(--text-secondary)">{$t('正在激活…')}</p>
      {:else if linkResult}
        <div class="py-4 text-center">
          <p class="text-lg font-semibold" style="color: {linkResult.success ? '#16a34a' : '#dc2626'}">{linkResult.title}</p>
          <p class="mt-2 text-sm" style="color: var(--text-secondary)">{linkResult.subtitle}</p>
          <a class="btn btn-primary mt-6" href="/login">{$t('去登录')}</a>
        </div>
      {:else}
        {#if message}
          <div role="alert" class="mb-3 rounded-md border px-3 py-2 text-sm" style="border-color: {success ? '#6ee7b7' : '#fca5a5'}; color: {success ? '#047857' : '#dc2626'}">{message}</div>
        {/if}
        <form class="space-y-4" onsubmit={activate}>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('激活渠道')}</label>
            <div class="flex gap-2">
              <button type="button" class="btn btn-outline flex-1" class:btn-primary={channel === 'mail'} onclick={() => (channel = 'mail')}>{$t('邮箱')}</button>
              <button type="button" class="btn btn-outline flex-1" class:btn-primary={channel === 'sms'} onclick={() => (channel = 'sms')}>{$t('手机')}</button>
            </div>
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('邮箱或手机号')}</label>
            <input class="input" type="text" bind:value={account} placeholder={$t('请输入注册时使用的邮箱或手机号')} />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('验证码')}</label>
            <div class="flex gap-2">
              <input class="input flex-1" type="text" bind:value={code} placeholder={$t('请输入验证码')} autocomplete="one-time-code" />
              <button type="button" class="btn btn-outline whitespace-nowrap" disabled={countdown > 0 || sending} onclick={resend}>
                {countdown > 0 ? `${countdown}s` : $t('获取验证码')}
              </button>
            </div>
          </div>
          <button class="btn btn-primary w-full" type="submit" disabled={activating}>{activating ? $t('激活中...') : $t('激活账号')}</button>
          <a class="block text-center text-sm" style="color: var(--primary)" href="/login">{$t('返回登录')}</a>
        </form>
      {/if}
    </div>
  </div>
</div>
