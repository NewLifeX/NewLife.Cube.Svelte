<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { getApi } from '#lib/api.ts';
  import { fetchMenus } from '#lib/stores/user.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import { validatePassword, validatePasswordConfirm } from '#lib/utils/password.ts';
  import { saveTenant } from '#lib/utils/tenant.ts';
  import { sanitizeHtml } from '#lib/utils/sanitize.ts';
  import type { AuthCategory, LoginConfig } from '@newlifex/cube';
  import { t } from '#lib/utils/i18n.ts';

  let activeTab = $state<'password' | 'mobile' | 'mail'>('password');
  let config = $state<LoginConfig | null>(null);
  let loading = $state(false);
  let sending = $state(false);
  let countdown = $state(0);
  let error = $state('');
  let pending = $state('');
  let oauthMode = $state(false);

  let username = $state('');
  let email = $state('');
  let mobile = $state('');
  let code = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let oauthToken = $state('');
  let tenantCode = $state('');

  let showCaptcha = $state(false);
  let captchaId = $state('');
  let captchaCode = $state('');
  let captchaImage = $state('');
  let captchaSvg = $state('');

  let timer: ReturnType<typeof setInterval> | null = null;

  const tabs = $derived.by(() => {
    const register = config?.register;
    const list: Array<{ key: 'password' | 'mobile' | 'mail'; title: string }> = [];
    if (register?.password !== false) list.push({ key: 'password', title: $t('账号注册') });
    if (register?.sms) list.push({ key: 'mobile', title: $t('手机注册') });
    if (register?.mail) list.push({ key: 'mail', title: $t('邮箱注册') });
    return list;
  });
  const mailRequired = $derived(config?.register?.requireMailVerify === true);
  const mobileRequired = $derived(config?.register?.requireMobileVerify === true);
  const enableTenant = $derived(config?.enableTenant === true);
  const needUsername = $derived(activeTab === 'password' || oauthMode);
  const needMailField = $derived(oauthMode || activeTab === 'password' || activeTab === 'mail' || mailRequired || !!email);
  const needMobileField = $derived(oauthMode || activeTab === 'mobile' || mobileRequired);

  onMount(async () => {
    try {
      const res = await getApi().user.getLoginConfig();
      config = res?.data ?? null;
      tenantCode = config?.code ?? '';
      if (config?.register?.captcha) {
        showCaptcha = true;
        await loadCaptcha();
      }
      if (config?.register?.password === false) {
        if (config.register.sms) activeTab = 'mobile';
        else if (config.register.mail) activeTab = 'mail';
      }
    } catch {
      /* 配置失败时按默认注册表单 */
    }

    const token = page.url.searchParams.get('oauthToken') ?? '';
    if (!token) return;
    oauthMode = true;
    oauthToken = token;
    try {
      const res = await getApi().user.getOAuthPendingInfo(token);
      username = res?.data?.username ?? '';
      email = res?.data?.email ?? '';
      mobile = res?.data?.mobile ?? '';
    } catch {
      error = $t('OAuth 预填信息已过期，请重新发起登录');
    }
  });

  async function loadCaptcha() {
    try {
      const res = await getApi().user.getCaptcha();
      captchaId = res?.data?.captchaId ?? '';
      const image = String(res?.data?.image ?? '');
      if (image.startsWith('data:') || image.startsWith('/')) {
        captchaImage = image;
        captchaSvg = '';
      } else {
        captchaImage = '';
        captchaSvg = image;
      }
      captchaCode = '';
    } catch {
      showCaptcha = false;
    }
  }

  async function sendRegisterCode() {
    const channel = activeTab === 'mobile' ? 'Sms' : 'Mail';
    const account = activeTab === 'mobile' ? mobile : email;
    if (!account) {
      error = channel === 'Sms' ? $t('请输入手机号') : $t('请输入邮箱');
      return;
    }
    if (showCaptcha && !captchaCode) {
      error = $t('请输入图形验证码');
      return;
    }
    sending = true;
    error = '';
    try {
      await getApi().user.sendCode({
        channel,
        username: account,
        action: 'register',
        captchaId: captchaId || undefined,
        captchaCode: captchaCode || undefined,
      });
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
      error = e instanceof Error ? e.message : $t('发送失败');
      if (showCaptcha) await loadCaptcha();
    } finally {
      sending = false;
    }
  }

  function buildPayload(): Record<string, unknown> {
    const category: AuthCategory = oauthMode ? 'oauth' : activeTab === 'mobile' ? 'mobile' : activeTab === 'mail' ? 'mail' : '';
    const payload: Record<string, unknown> = {
      category,
      username: username || (activeTab === 'mobile' ? mobile : email),
      email: email || undefined,
      mobile: mobile || undefined,
      code: code || undefined,
      password,
      confirmPassword,
      oauthToken: oauthMode ? oauthToken : undefined,
      tenantCode: tenantCode || undefined,
    };
    if (showCaptcha) {
      payload.captchaId = captchaId;
      payload.captchaCode = captchaCode;
    }
    return payload;
  }

  async function onSubmit(event: Event) {
    event.preventDefault();
    error = '';
    pending = '';

    const passwordError = validatePassword(password, config?.security);
    if (passwordError) {
      error = passwordError;
      return;
    }
    const confirmError = validatePasswordConfirm(password, confirmPassword);
    if (confirmError) {
      error = confirmError;
      return;
    }
    if (!oauthMode && activeTab === 'password') {
      if (!username) {
        error = $t('请输入用户名');
        return;
      }
      if (mailRequired && !email) {
        error = $t('请输入邮箱');
        return;
      }
      if (mobileRequired && !mobile) {
        error = $t('请输入手机号');
        return;
      }
    }
    if (activeTab === 'mobile' && (!mobile || !code)) {
      error = $t('请填写手机号和验证码');
      return;
    }
    if (activeTab === 'mail' && (!email || !code)) {
      error = $t('请填写邮箱和验证码');
      return;
    }
    if (showCaptcha && !captchaCode) {
      error = $t('请输入图形验证码');
      return;
    }

    loading = true;
    try {
      if (enableTenant && tenantCode) saveTenant(tenantCode);
      const res = await getApi().user.register(buildPayload() as never);
      const data = (res?.data ?? {}) as unknown as Record<string, unknown>;
      if (data.pendingActivation) {
        pending = $t('注册成功，请先完成邮箱/手机激活后再登录');
        return;
      }
      if (data.accessToken) {
        getApi().tokenManager.setToken(String(data.accessToken), Number(data.expireIn) || undefined);
        await fetchMenus();
        await goto('/', { replace: true });
        return;
      }
      await goto('/login', { replace: true });
    } catch (e) {
      error = e instanceof Error ? e.message : $t('注册失败');
      if (showCaptcha) await loadCaptcha();
    } finally {
      loading = false;
    }
  }
</script>

<svelte:head>
  <title>{$t('注册账号')} - {$siteTitle}</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 px-4">
  <div class="w-full max-w-lg">
    <div class="card">
      <div class="mb-4 text-center">
        <h1 class="text-2xl font-bold">{$t('注册账号')}</h1>
        <p class="mt-1 text-sm" style="color: var(--text-secondary)">{$siteTitle}</p>
      </div>

      {#if oauthMode}
        <div class="mb-3 rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-700">{$t('第三方账号首次登录，请补全密码完成本地账号创建')}</div>
      {/if}
      {#if error}
        <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>
      {/if}
      {#if pending}
        <div role="alert" class="mb-3 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {pending}
          <a class="ml-2 underline" href="/login">{$t('去登录')}</a>
        </div>
      {/if}

      {#if !oauthMode && tabs.length > 1}
        <div class="mb-3 flex gap-2">
          {#each tabs as tab}
            <button type="button" class="rounded border px-3 py-1.5 text-sm" style="border-color: var(--border)" class:font-semibold={activeTab === tab.key} onclick={() => (activeTab = tab.key)}>
              {tab.title}
            </button>
          {/each}
        </div>
      {/if}

      <form class="space-y-3" onsubmit={onSubmit}>
        {#if needUsername}
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('用户名')}</label>
            <input class="input" type="text" bind:value={username} readonly={oauthMode} placeholder={$t('请输入用户名')} autocomplete="username" />
          </div>
        {/if}
        {#if needMailField}
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('邮箱')}{mailRequired ? ' *' : ''}</label>
            <input class="input" type="email" bind:value={email} placeholder={$t('请输入邮箱')} autocomplete="email" />
          </div>
        {/if}
        {#if needMobileField}
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('手机号')}{mobileRequired ? ' *' : ''}</label>
            <input class="input" type="tel" bind:value={mobile} placeholder={$t('请输入手机号')} autocomplete="tel" />
          </div>
        {/if}
        {#if activeTab === 'mobile' || activeTab === 'mail'}
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('验证码')}</label>
            <div class="flex gap-2">
              <input class="input flex-1" type="text" bind:value={code} placeholder={$t('请输入验证码')} autocomplete="one-time-code" />
              <button type="button" class="btn btn-outline whitespace-nowrap" disabled={countdown > 0 || sending} onclick={sendRegisterCode}>
                {countdown > 0 ? `${countdown}s` : $t('获取验证码')}
              </button>
            </div>
          </div>
        {/if}
        {#if showCaptcha}
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('图形验证码')}</label>
            <div class="flex items-center gap-2">
              <input class="input flex-1" type="text" bind:value={captchaCode} placeholder={$t('请输入图形验证码')} />
              <button type="button" class="h-10 min-w-24 rounded border px-2" style="border-color: var(--border)" onclick={loadCaptcha}>
                {#if captchaImage}
                  <img src={captchaImage} alt={$t('验证码')} class="h-8" />
                {:else if captchaSvg}
                  <span class="block h-8 w-24 overflow-hidden">{@html sanitizeHtml(captchaSvg)}</span>
                {:else}
                  <span class="text-xs">{$t('刷新验证码')}</span>
                {/if}
              </button>
            </div>
          </div>
        {/if}
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('密码')}</label>
          <input class="input" type="password" bind:value={password} placeholder={$t('请输入密码')} autocomplete="new-password" />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('确认密码')}</label>
          <input class="input" type="password" bind:value={confirmPassword} placeholder={$t('请再次输入密码')} autocomplete="new-password" />
        </div>
        {#if enableTenant}
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('租户编码')}</label>
            <input class="input" type="text" bind:value={tenantCode} placeholder={$t('请输入租户编码')} />
          </div>
        {/if}
        <button class="btn btn-primary w-full" type="submit" disabled={loading}>
          {loading ? $t('提交中...') : oauthMode ? $t('完成绑定并登录') : $t('立即注册')}
        </button>
      </form>

      <div class="mt-3 text-center text-sm">
        {$t('已有账号？')}<a style="color: var(--primary)" href="/login">{$t('去登录')}</a>
      </div>
    </div>
  </div>
</div>
