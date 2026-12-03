<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { login, loginByCode, verifyMfa, fetchMenus, fetchUserInfo, type LoginOutcome } from '$lib/stores/user';
  import { siteConfig as appSiteConfig, siteTitle } from '$lib/stores/app';
  import { getApi } from '$lib/api';
  import { resolveLoginRedirect } from '$lib/utils/redirect';
  import { saveTenant } from '$lib/utils/tenant';
  import type { LoginConfig, SiteConfig } from '@newlifex/cube';

  const redirectTarget = $derived(resolveLoginRedirect(page.url.searchParams.get('redirect')));

  let username = $state('');
  let password = $state('');
  let remember = $state(false);
  let tenantCode = $state('');
  let activeTab = $state<'password' | 'sms' | 'mail'>('password');
  let loading = $state(false);
  let error = $state('');
  let notice = $state('');

  let smsAccount = $state('');
  let smsCode = $state('');
  let smsCountdown = $state(0);
  let mailAccount = $state('');
  let mailCode = $state('');
  let mailCountdown = $state(0);
  let codeLoading = $state(false);

  let loginConfig = $state<LoginConfig | null>(null);
  let site = $state<SiteConfig | null>(null);

  // 图形验证码
  let captchaRequired = $state(false);
  let captchaId = $state('');
  let captchaImage = $state('');
  let captchaSvg = $state('');
  let captchaCode = $state('');

  // MFA
  let mfaVisible = $state(false);
  let mfaToken = $state('');
  let mfaCode = $state('');
  let mfaError = $state('');
  let mfaLoading = $state(false);

  // 待激活
  let pendingAccount = $state('');
  let pendingChannel = $state('Mail');
  let pendingMessage = $state('');

  let smsTimer: ReturnType<typeof setInterval> | null = null;
  let mailTimer: ReturnType<typeof setInterval> | null = null;

  const passwordEnabled = $derived(loginConfig?.login?.password !== false);
  const smsEnabled = $derived(loginConfig?.login?.sms === true);
  const mailEnabled = $derived(loginConfig?.login?.mail === true);
  const registerEnabled = $derived(loginConfig?.register?.enabled === true);
  const forgotEnabled = $derived(smsEnabled || mailEnabled);
  const enableTenant = $derived(loginConfig?.enableTenant === true);

  const backgroundStyle = $derived(
    site?.loginBackground ? `background-image: url(${site.loginBackground}); background-size: cover;` : '',
  );

  onMount(async () => {
    if (getApi().tokenManager.getToken()) {
      // 只信任有效令牌：过期令牌先清理，避免 /Auth/Info 401 触发登录页回跳循环
      const info = await fetchUserInfo();
      if (info) {
        await goto(redirectTarget, { replaceState: true });
        return;
      }
      getApi().tokenManager.clearToken();
    }
    await Promise.all([loadLoginConfig(), loadSite()]);
  });

  async function loadLoginConfig() {
    try {
      const res = await getApi().user.getLoginConfig();
      const cfg = res?.data ?? null;
      loginConfig = cfg;
      if (cfg) {
        tenantCode = cfg.code ?? '';
        if (cfg.login?.password === false) {
          if (cfg.login.sms) activeTab = 'sms';
          else if (cfg.login.mail) activeTab = 'mail';
        }
        if (cfg.login?.captcha) {
          captchaRequired = true;
          await loadCaptcha();
        }
      }
    } catch {
      // 配置加载失败不阻塞登录（后端仍会校验）
    }
  }

  async function loadSite() {
    try {
      const res = await getApi().site.getSite();
      if (res?.data) {
        site = res.data;
        appSiteConfig.set(res.data);
      }
    } catch {
      /* 站点信息失败保持默认标题 */
    }
  }

  async function loadCaptcha() {
    try {
      const res = await getApi().user.getCaptcha();
      const data = res?.data;
      captchaId = data?.captchaId ?? '';
      const image = String(data?.image ?? '');
      if (image.startsWith('data:') || image.startsWith('/')) {
        captchaImage = image;
        captchaSvg = '';
      } else {
        captchaImage = '';
        captchaSvg = image;
      }
      captchaCode = '';
    } catch {
      captchaRequired = false;
    }
  }

  function startCountdown(target: 'sms' | 'mail') {
    if (target === 'sms') {
      if (smsTimer) clearInterval(smsTimer);
      smsCountdown = 60;
      smsTimer = setInterval(() => {
        smsCountdown -= 1;
        if (smsCountdown <= 0 && smsTimer) {
          clearInterval(smsTimer);
          smsTimer = null;
        }
      }, 1000);
    } else {
      if (mailTimer) clearInterval(mailTimer);
      mailCountdown = 60;
      mailTimer = setInterval(() => {
        mailCountdown -= 1;
        if (mailCountdown <= 0 && mailTimer) {
          clearInterval(mailTimer);
          mailTimer = null;
        }
      }, 1000);
    }
  }

  /** 统一处理登录结果：MFA / 待激活 / 成功 / 失败 */
  async function handleOutcome(outcome: LoginOutcome, account: string): Promise<void> {
    if (outcome.ok) {
      notice = '';
      await fetchMenus();
      await goto(redirectTarget, { replaceState: true });
      return;
    }
    if (outcome.mfaToken) {
      mfaToken = outcome.mfaToken;
      mfaCode = '';
      mfaError = '';
      mfaVisible = true;
      return;
    }
    if (outcome.pendingActivation) {
      pendingAccount = account;
      pendingChannel = (outcome.channels ?? []).includes('sms') ? 'Sms' : 'Mail';
      pendingMessage = outcome.message || '账号尚未激活，请先完成激活后再登录';
      return;
    }
    error = outcome.message || '登录失败';
    if (captchaRequired) await loadCaptcha();
  }

  async function handlePasswordLogin(event: Event) {
    event.preventDefault();
    if (loading) return;
    error = '';
    pendingMessage = '';
    if (!username || !password) {
      error = '请输入用户名和密码';
      return;
    }
    if (captchaRequired && !captchaCode) {
      error = '请输入验证码';
      return;
    }
    loading = true;
    try {
      if (enableTenant) saveTenant(tenantCode.trim());
      const outcome = await login(username, password, {
        captchaId: captchaId || undefined,
        captchaCode: captchaCode || undefined,
        remember,
      });
      await handleOutcome(outcome, username);
    } finally {
      loading = false;
    }
  }

  async function sendLoginCode(channel: 'Sms' | 'Mail') {
    const account = channel === 'Sms' ? smsAccount.trim() : mailAccount.trim();
    if (!account) {
      error = channel === 'Sms' ? '请输入手机号' : '请输入邮箱地址';
      return;
    }
    error = '';
    try {
      await getApi().user.sendCode({ channel, username: account, action: 'login' });
      startCountdown(channel === 'Sms' ? 'sms' : 'mail');
    } catch (e) {
      error = e instanceof Error ? e.message : '验证码发送失败';
    }
  }

  async function handleCodeLogin(category: 'mobile' | 'mail', event: Event) {
    event.preventDefault();
    if (codeLoading) return;
    error = '';
    pendingMessage = '';
    const account = category === 'mobile' ? smsAccount.trim() : mailAccount.trim();
    const code = category === 'mobile' ? smsCode.trim() : mailCode.trim();
    if (!account) {
      error = category === 'mobile' ? '请输入手机号' : '请输入邮箱地址';
      return;
    }
    if (!code) {
      error = '请输入验证码';
      return;
    }
    codeLoading = true;
    try {
      if (enableTenant) saveTenant(tenantCode.trim());
      const outcome = await loginByCode(account, code, category);
      await handleOutcome(outcome, account);
    } finally {
      codeLoading = false;
    }
  }

  async function submitMfa(event: Event) {
    event.preventDefault();
    if (!mfaCode) {
      mfaError = '请输入验证码';
      return;
    }
    mfaLoading = true;
    mfaError = '';
    try {
      const outcome = await verifyMfa(mfaToken, mfaCode);
      if (outcome.ok) {
        mfaVisible = false;
        await fetchMenus();
        await goto(redirectTarget, { replaceState: true });
      } else {
        mfaError = outcome.message;
      }
    } finally {
      mfaLoading = false;
    }
  }

  async function resendActivation() {
    if (!pendingAccount) return;
    try {
      await getApi().user.sendActivateCode(pendingChannel, pendingAccount);
      pendingMessage = '激活信息已发送，请查收后完成激活';
    } catch (e) {
      error = e instanceof Error ? e.message : '发送失败';
    }
  }

  function oauthLogin(name: string) {
    const target = window.location.origin + redirectTarget;
    window.location.href = `/Sso/Login/${encodeURIComponent(name)}?r=${encodeURIComponent(target)}`;
  }
</script>

<svelte:head>
  <title>登录 - {$siteTitle}</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 px-4" style={backgroundStyle}>
  <div class="w-full max-w-md">
    <div class="card">
      <div class="mb-6 text-center">
        {#if site?.logo}
          <img src={site.logo} alt="" class="mx-auto mb-2 h-12 w-12 object-contain" />
        {/if}
        <h1 class="text-2xl font-bold">{site?.name || $siteTitle}</h1>
        {#if site?.loginTip}
          <p class="mt-1 text-sm" style="color: var(--text-secondary)">{site.loginTip}</p>
        {/if}
      </div>

      {#if pendingMessage}
        <div role="alert" class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-700">
          <span>{pendingMessage}</span>
          <button type="button" class="underline" onclick={resendActivation}>重新发送</button>
        </div>
      {/if}
      {#if error}
        <div role="alert" data-testid="login-error" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>
      {/if}
      {#if notice}
        <div class="mb-3 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</div>
      {/if}

      <!-- 登录方式 -->
      <div class="mb-4 flex gap-2 border-b pb-2" style="border-color: var(--border)">
        {#if passwordEnabled}
          <button type="button" class="px-2 py-1 text-sm" class:font-semibold={activeTab === 'password'} class:opacity-60={activeTab !== 'password'} onclick={() => (activeTab = 'password')}>密码登录</button>
        {/if}
        {#if smsEnabled}
          <button type="button" class="px-2 py-1 text-sm" class:font-semibold={activeTab === 'sms'} class:opacity-60={activeTab !== 'sms'} onclick={() => (activeTab = 'sms')}>手机验证码</button>
        {/if}
        {#if mailEnabled}
          <button type="button" class="px-2 py-1 text-sm" class:font-semibold={activeTab === 'mail'} class:opacity-60={activeTab !== 'mail'} onclick={() => (activeTab = 'mail')}>邮箱验证码</button>
        {/if}
      </div>

      {#if activeTab === 'password'}
        <form class="space-y-4" onsubmit={handlePasswordLogin}>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-username">用户名</label>
            <input id="login-username" class="input" type="text" bind:value={username} placeholder="请输入用户名" autocomplete="username" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-password">密码</label>
            <input id="login-password" class="input" type="password" bind:value={password} placeholder="请输入密码" autocomplete="current-password" />
          </div>
          {#if captchaRequired}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-captcha">验证码</label>
              <div class="flex items-center gap-2">
                <input id="login-captcha" class="input flex-1" type="text" bind:value={captchaCode} placeholder="请输入验证码" autocomplete="off" />
                <button type="button" class="h-10 min-w-24 rounded border px-2" style="border-color: var(--border)" title="点击刷新" onclick={loadCaptcha}>
                  {#if captchaImage}
                    <img src={captchaImage} alt="验证码" class="h-8" />
                  {:else if captchaSvg}
                    <span class="block h-8 w-24 overflow-hidden">{@html captchaSvg}</span>
                  {:else}
                    <span class="text-xs">刷新验证码</span>
                  {/if}
                </button>
              </div>
            </div>
          {/if}
          {#if enableTenant}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-tenant">租户编码</label>
              <input id="login-tenant" class="input" type="text" bind:value={tenantCode} placeholder="请输入租户编码" autocomplete="organization" />
            </div>
          {/if}
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" bind:checked={remember} />
            记住登录状态
          </label>
          <button class="btn btn-primary w-full" type="submit" disabled={loading}>{loading ? '登录中...' : '登录'}</button>
        </form>
      {:else if activeTab === 'sms'}
        <form class="space-y-4" onsubmit={(e) => handleCodeLogin('mobile', e)}>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">手机号</label>
            <input class="input" type="tel" bind:value={smsAccount} placeholder="请输入手机号" autocomplete="tel" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">验证码</label>
            <div class="flex gap-2">
              <input class="input flex-1" type="text" bind:value={smsCode} placeholder="请输入验证码" autocomplete="one-time-code" />
              <button type="button" class="btn btn-outline whitespace-nowrap" disabled={smsCountdown > 0} onclick={() => sendLoginCode('Sms')}>
                {smsCountdown > 0 ? `${smsCountdown}s` : '获取验证码'}
              </button>
            </div>
          </div>
          {#if enableTenant}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">租户编码</label>
              <input class="input" type="text" bind:value={tenantCode} placeholder="请输入租户编码" />
            </div>
          {/if}
          <button class="btn btn-primary w-full" type="submit" disabled={codeLoading}>{codeLoading ? '登录中...' : '登录'}</button>
        </form>
      {:else}
        <form class="space-y-4" onsubmit={(e) => handleCodeLogin('mail', e)}>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">邮箱</label>
            <input class="input" type="email" bind:value={mailAccount} placeholder="请输入邮箱地址" autocomplete="email" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">验证码</label>
            <div class="flex gap-2">
              <input class="input flex-1" type="text" bind:value={mailCode} placeholder="请输入验证码" autocomplete="one-time-code" />
              <button type="button" class="btn btn-outline whitespace-nowrap" disabled={mailCountdown > 0} onclick={() => sendLoginCode('Mail')}>
                {mailCountdown > 0 ? `${mailCountdown}s` : '获取验证码'}
              </button>
            </div>
          </div>
          {#if enableTenant}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">租户编码</label>
              <input class="input" type="text" bind:value={tenantCode} placeholder="请输入租户编码" />
            </div>
          {/if}
          <button class="btn btn-primary w-full" type="submit" disabled={codeLoading}>{codeLoading ? '登录中...' : '登录'}</button>
        </form>
      {/if}

      <div class="mt-3 flex justify-between text-sm">
        {#if forgotEnabled}
          <a style="color: var(--primary)" href="/forgot-password">忘记密码？</a>
        {:else}
          <span></span>
        {/if}
        {#if registerEnabled}
          <a style="color: var(--primary)" href="/register">注册账号</a>
        {/if}
      </div>

      {#if loginConfig?.oauth?.length}
        <div class="mt-6">
          <div class="relative">
            <div class="absolute inset-0 flex items-center"><div class="w-full border-t" style="border-color: var(--border)"></div></div>
            <div class="relative flex justify-center text-sm"><span class="px-2" style="background: var(--bg); color: var(--text-secondary)">第三方登录</span></div>
          </div>
          <div class="mt-4 flex flex-wrap justify-center gap-3">
            {#each loginConfig.oauth as provider}
              <button type="button" class="flex items-center gap-2 rounded border px-3 py-1.5 text-sm" style="border-color: var(--border)" onclick={() => oauthLogin(provider.name)}>
                {#if provider.logo}
                  <img src={provider.logo} alt="" class="h-5 w-5 object-contain" />
                {/if}
                {provider.nickName || provider.name}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if site?.copyright || site?.registration}
        <div class="mt-6 text-center text-xs" style="color: var(--text-secondary)">
          {#if site.copyright}
            <div>{@html site.copyright}</div>
          {/if}
          {#if site.registration}
            <a href="https://www.beianx.cn/" target="_blank" rel="noopener noreferrer" class="hover:underline">{site.registration}</a>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</div>

<!-- MFA 二步验证 -->
{#if mfaVisible}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <form class="card w-full max-w-sm m-4" onsubmit={submitMfa}>
      <h3 class="mb-2 text-lg font-bold">二步验证</h3>
      <p class="mb-4 text-sm" style="color: var(--text-secondary)">请输入 Authenticator 验证码或备用码</p>
      {#if mfaError}
        <div role="alert" class="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{mfaError}</div>
      {/if}
      <input class="input" type="text" bind:value={mfaCode} placeholder="请输入验证码" autocomplete="one-time-code" />
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="btn btn-outline" onclick={() => (mfaVisible = false)}>取消</button>
        <button type="submit" class="btn btn-primary" disabled={mfaLoading}>{mfaLoading ? '验证中...' : '验证'}</button>
      </div>
    </form>
  </div>
{/if}
