<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { login, loginByCode, verifyMfa, fetchMenus, fetchUserInfo, type LoginOutcome } from '#lib/stores/user.ts';
  import { siteConfig as appSiteConfig, siteTitle } from '#lib/stores/app.ts';
  import { getApi } from '#lib/api.ts';
  import { resolveLoginRedirect } from '#lib/utils/redirect.ts';
  import { saveTenant } from '#lib/utils/tenant.ts';
  import { t } from '#lib/utils/i18n.ts';
  import { sanitizeHtml } from '#lib/utils/sanitize.ts';
  import LanguageSwitch from '#lib/components/LanguageSwitch.svelte';
  import Icon from '#lib/components/Icon.svelte';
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
  let rateLimited = $state(false);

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

  // 发送验证码时的图形验证码（login.sendCode）
  let sendCodeCaptchaId = $state('');
  let sendCodeCaptchaImage = $state('');
  let sendCodeCaptchaSvg = $state('');
  let sendCodeCaptchaCode = $state('');
  let sendCodeCaptchaError = $state('');
  const sendCodeCaptchaRequired = $derived(loginConfig?.login?.sendCode === true);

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
  // 已开启「登录页显示租户」且解析到租户时提示，避免用户进到默认租户而毫不知情
  const tenantTip = $derived(
    loginConfig?.loginShowTenant && loginConfig?.tenantName
      ? $t('正在登录：{0}', loginConfig.tenantName)
      : '',
  );

  const backgroundStyle = $derived(
    site?.loginBackground ? `background-image: url(${site.loginBackground}); background-size: cover;` : '',
  );

  onMount(async () => {
    if (getApi().tokenManager.getToken()) {
      // 只信任有效令牌：过期令牌先清理，避免 /Auth/Info 401 触发登录页回跳循环
      const info = await fetchUserInfo();
      if (info) {
        await goto(redirectTarget, { replace: true });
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
        if (cfg.login?.sendCode) await loadSendCodeCaptcha();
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

  async function loadSendCodeCaptcha() {
    try {
      const res = await getApi().user.getCaptcha();
      const data = res?.data;
      sendCodeCaptchaId = data?.captchaId ?? '';
      const image = String(data?.image ?? '');
      if (image.startsWith('data:') || image.startsWith('/')) {
        sendCodeCaptchaImage = image;
        sendCodeCaptchaSvg = '';
      } else {
        sendCodeCaptchaImage = '';
        sendCodeCaptchaSvg = image;
      }
      sendCodeCaptchaCode = '';
      sendCodeCaptchaError = '';
    } catch {
      sendCodeCaptchaError = $t('验证码加载失败');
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
      await goto(redirectTarget, { replace: true });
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
      pendingMessage = outcome.message || $t('账号尚未激活，请先完成激活后再登录');
      return;
    }
    error = outcome.message || $t('登录失败');
    rateLimited = outcome.code === 429 || /频繁|too many|rate/i.test(outcome.message || '');
    if (rateLimited) error = $t('请求过于频繁，请稍后再试');
    if (captchaRequired) await loadCaptcha();
  }

  async function handlePasswordLogin(event: Event) {
    event.preventDefault();
    if (loading) return;
    error = '';
    rateLimited = false;
    pendingMessage = '';
    if (!username || !password) {
      error = $t('请输入用户名和密码');
      return;
    }
    if (captchaRequired && !captchaCode) {
      error = $t('请输入验证码');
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
      error = channel === 'Sms' ? $t('请输入手机号') : $t('请输入邮箱地址');
      return;
    }
    if (sendCodeCaptchaRequired && !sendCodeCaptchaCode.trim()) {
      sendCodeCaptchaError = $t('请输入验证码');
      return;
    }
    error = '';
    rateLimited = false;
    try {
      await getApi().user.sendCode({
        channel,
        username: account,
        action: 'login',
        captchaId: sendCodeCaptchaRequired ? sendCodeCaptchaId : undefined,
        captchaCode: sendCodeCaptchaRequired ? sendCodeCaptchaCode.trim() : undefined,
      });
      startCountdown(channel === 'Sms' ? 'sms' : 'mail');
      notice = $t('验证码已发送');
      sendCodeCaptchaCode = '';
    } catch (e: any) {
      const message = e instanceof Error ? e.message : $t('验证码发送失败');
      if (e?.code === 429 || /频繁|too many|rate/i.test(message)) {
        rateLimited = true;
        error = $t('请求过于频繁，请稍后再试');
        startCountdown(channel === 'Sms' ? 'sms' : 'mail');
      } else {
        error = message;
        if (sendCodeCaptchaRequired) {
          sendCodeCaptchaError = message;
          await loadSendCodeCaptcha();
        }
      }
    }
  }

  async function handleCodeLogin(category: 'mobile' | 'mail', event: Event) {
    event.preventDefault();
    if (codeLoading) return;
    error = '';
    rateLimited = false;
    pendingMessage = '';
    const account = category === 'mobile' ? smsAccount.trim() : mailAccount.trim();
    const code = category === 'mobile' ? smsCode.trim() : mailCode.trim();
    if (!account) {
      error = category === 'mobile' ? $t('请输入手机号') : $t('请输入邮箱地址');
      return;
    }
    if (!code) {
      error = $t('请输入验证码');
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
      mfaError = $t('请输入验证码');
      return;
    }
    mfaLoading = true;
    mfaError = '';
    try {
      const outcome = await verifyMfa(mfaToken, mfaCode);
      if (outcome.ok) {
        mfaVisible = false;
        await fetchMenus();
        await goto(redirectTarget, { replace: true });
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
      pendingMessage = $t('激活信息已发送，请查收后完成激活');
    } catch (e) {
      error = e instanceof Error ? e.message : $t('发送失败');
    }
  }

  function oauthLogin(name: string) {
    const target = window.location.origin + redirectTarget;
    window.location.href = `/Sso/Login/${encodeURIComponent(name)}?source=front-end&redirect_uri=${encodeURIComponent(target)}`;
  }
</script>

<svelte:head>
  <title>{$t('登录')} - {$siteTitle}</title>
</svelte:head>

<div class="login-page" class:has-bg={!!site?.loginBackground} style={backgroundStyle}>
  <aside class="login-brand">
    <div class="flex items-center gap-3">
      {#if site?.logo}
        <img src={site.logo} alt="" class="h-11 w-11 rounded-lg object-contain" />
      {:else}
        <div class="h-11 w-11 rounded-lg bg-white/20"></div>
      {/if}
      <div>
        <p class="text-base font-semibold leading-tight">{site?.name || $siteTitle}</p>
        <p class="text-xs text-white/70">{$t('NewLife Cube · Svelte SPA 皮肤')}</p>
      </div>
    </div>
    <h2 class="login-brand-title">{$t('一套账号，管理所有业务')}</h2>
    <p class="login-brand-slogan">
      {site?.loginTip || $t('统一角色、菜单与权限位校验；多租户隔离、11 语言词表与完整审计日志，登录后直达工作台。')}
    </p>
    <ul class="login-brand-features">
      <li><Icon name="shield" class="h-[18px] w-[18px]" /><span>{$t('角色 + 菜单 + 权限位三层校验，按钮按权限位隐藏')}</span></li>
      <li><Icon name="users" class="h-[18px] w-[18px]" /><span>{$t('一个账号可切换多个租户与系统管理后台')}</span></li>
      <li><Icon name="globe" class="h-[18px] w-[18px]" /><span>{$t('11 语言词表与 RTL：界面、菜单与字段随语言切换')}</span></li>
      <li><Icon name="star" class="h-[18px] w-[18px]" /><span>{$t('AI 助手与系统诊断，管理员可在工作台直接触发')}</span></li>
    </ul>
    <p class="login-brand-foot">NewLife Cube · {$t('第三代魔方皮肤')}</p>
  </aside>

  <div class="login-panel">
  <div class="absolute right-4 top-4 z-10 rounded-md bg-white/90 px-2 py-1 shadow-sm dark:bg-gray-900/90">
    <LanguageSwitch options={site?.language?.options} current={site?.language?.current} locked={site?.language?.locked} />
  </div>
  <div class="w-full max-w-md">
    <div class="card">
      <div class="mb-6 text-center">
        {#if site?.logo}
          <img src={site.logo} alt="" class="mx-auto mb-2 h-12 w-12 object-contain" />
        {/if}
        <h1 class="text-2xl font-bold">{site?.name || $siteTitle}</h1>
        {#if site?.loginTip}
          <p class="mt-1 text-sm" style="color: var(--text-secondary)">{site.loginTip}</p>
        {:else}
          <p class="mt-1 text-sm" style="color: var(--text-secondary)">{$t('登录')} · {$t('魔方管理平台')}</p>
        {/if}
      </div>

      {#if pendingMessage}
        <div role="alert" class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-700">
          <span>{pendingMessage}</span>
          <button type="button" class="underline" onclick={resendActivation}>{$t('重新发送')}</button>
        </div>
      {/if}
      {#if error}
        <div role="alert" data-testid="login-error" class="mb-3 rounded-md border px-3 py-2 text-sm" style={rateLimited ? 'border-amber-300;background:#fffbeb;color:#b45309' : 'border-red-300;background:#fef2f2;color:#dc2626'}>
          {#if rateLimited}<b>{$t('请求过于频繁')}。</b>{/if}{error}
        </div>
      {/if}
      {#if notice}
        <div class="mb-3 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</div>
      {/if}

      <!-- 登录方式 -->
      <div class="mb-4 flex gap-2 border-b pb-2" style="border-color: var(--border)">
        {#if passwordEnabled}
          <button type="button" class="px-2 py-1 text-sm" class:font-semibold={activeTab === 'password'} class:opacity-60={activeTab !== 'password'} onclick={() => (activeTab = 'password')}>{$t('密码登录')}</button>
        {/if}
        {#if smsEnabled}
          <button type="button" class="px-2 py-1 text-sm" class:font-semibold={activeTab === 'sms'} class:opacity-60={activeTab !== 'sms'} onclick={() => (activeTab = 'sms')}>{$t('手机验证码')}</button>
        {/if}
        {#if mailEnabled}
          <button type="button" class="px-2 py-1 text-sm" class:font-semibold={activeTab === 'mail'} class:opacity-60={activeTab !== 'mail'} onclick={() => (activeTab = 'mail')}>{$t('邮箱验证码')}</button>
        {/if}
      </div>

      {#if activeTab === 'password'}
        <form class="space-y-4" onsubmit={handlePasswordLogin}>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-username">{$t('用户名')}</label>
            <input id="login-username" class="input" type="text" bind:value={username} placeholder={$t('请输入用户名')} autocomplete="username" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-password">{$t('密码')}</label>
            <input id="login-password" class="input" type="password" bind:value={password} placeholder={$t('请输入密码')} autocomplete="current-password" />
          </div>
          {#if captchaRequired}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-captcha">{$t('验证码')}</label>
              <div class="flex items-center gap-2">
                <input id="login-captcha" class="input flex-1" type="text" bind:value={captchaCode} placeholder={$t('请输入验证码')} autocomplete="off" />
                <button type="button" class="h-10 min-w-24 rounded border px-2" style="border-color: var(--border)" title={$t('点击刷新')} onclick={loadCaptcha}>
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
          {#if tenantTip}
            <!-- 多租户：明确告知正在登录哪个租户（后端已用 EnableTenant && LoginShowTenant 合成该开关） -->
            <div class="rounded border p-2 text-sm" style="border-color: var(--border); color: var(--text-secondary)" data-testid="login-tenant-tip">{tenantTip}</div>
          {/if}
          {#if enableTenant}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="login-tenant">{$t('租户编码')}</label>
              <input id="login-tenant" class="input" type="text" bind:value={tenantCode} placeholder={$t('请输入租户编码')} autocomplete="organization" />
            </div>
          {/if}
          <label class="flex items-center gap-2 text-sm">
            <input type="checkbox" bind:checked={remember} />
            {$t('记住登录状态')}
          </label>
          <button class="btn btn-primary w-full" type="submit" disabled={loading}>{loading ? $t('登录中...') : $t('登录')}</button>
        </form>
      {:else if activeTab === 'sms'}
        <form class="space-y-4" onsubmit={(e) => handleCodeLogin('mobile', e)}>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('手机号')}</label>
            <input class="input" type="tel" bind:value={smsAccount} placeholder={$t('请输入手机号')} autocomplete="tel" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('验证码')}</label>
            <div class="flex gap-2">
              <input class="input flex-1" type="text" bind:value={smsCode} placeholder={$t('请输入验证码')} autocomplete="one-time-code" />
              <button type="button" class="btn btn-outline whitespace-nowrap" disabled={smsCountdown > 0} onclick={() => sendLoginCode('Sms')}>
                {smsCountdown > 0 ? `${smsCountdown}s` : $t('获取验证码')}
              </button>
            </div>
          </div>
          {#if sendCodeCaptchaRequired}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('图形验证码')}</label>
              <div class="flex items-center gap-2">
                <input class="input flex-1" type="text" bind:value={sendCodeCaptchaCode} placeholder={$t('请输入验证码')} autocomplete="off" />
                <button type="button" class="h-10 min-w-24 rounded border px-2" style="border-color: var(--border)" title={$t('刷新验证码')} onclick={loadSendCodeCaptcha}>
                  {#if sendCodeCaptchaImage}
                    <img src={sendCodeCaptchaImage} alt="captcha" class="h-8" />
                  {:else if sendCodeCaptchaSvg}
                    <span class="block h-8 w-24 overflow-hidden">{@html sanitizeHtml(sendCodeCaptchaSvg)}</span>
                  {:else}
                    <span class="text-xs">{$t('刷新验证码')}</span>
                  {/if}
                </button>
              </div>
              {#if sendCodeCaptchaError}<p class="mt-1 text-xs text-red-600">{sendCodeCaptchaError}</p>{/if}
            </div>
          {/if}
          {#if enableTenant}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('租户编码')}</label>
              <input class="input" type="text" bind:value={tenantCode} placeholder={$t('请输入租户编码')} />
            </div>
          {/if}
          <button class="btn btn-primary w-full" type="submit" disabled={codeLoading}>{codeLoading ? $t('登录中...') : $t('登录')}</button>
        </form>
      {:else}
        <form class="space-y-4" onsubmit={(e) => handleCodeLogin('mail', e)}>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('邮箱')}</label>
            <input class="input" type="email" bind:value={mailAccount} placeholder={$t('请输入邮箱地址')} autocomplete="email" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('验证码')}</label>
            <div class="flex gap-2">
              <input class="input flex-1" type="text" bind:value={mailCode} placeholder={$t('请输入验证码')} autocomplete="one-time-code" />
              <button type="button" class="btn btn-outline whitespace-nowrap" disabled={mailCountdown > 0} onclick={() => sendLoginCode('Mail')}>
                {mailCountdown > 0 ? `${mailCountdown}s` : $t('获取验证码')}
              </button>
            </div>
          </div>
          {#if sendCodeCaptchaRequired}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('图形验证码')}</label>
              <div class="flex items-center gap-2">
                <input class="input flex-1" type="text" bind:value={sendCodeCaptchaCode} placeholder={$t('请输入验证码')} autocomplete="off" />
                <button type="button" class="h-10 min-w-24 rounded border px-2" style="border-color: var(--border)" title={$t('刷新验证码')} onclick={loadSendCodeCaptcha}>
                  {#if sendCodeCaptchaImage}
                    <img src={sendCodeCaptchaImage} alt="captcha" class="h-8" />
                  {:else if sendCodeCaptchaSvg}
                    <span class="block h-8 w-24 overflow-hidden">{@html sanitizeHtml(sendCodeCaptchaSvg)}</span>
                  {:else}
                    <span class="text-xs">{$t('刷新验证码')}</span>
                  {/if}
                </button>
              </div>
              {#if sendCodeCaptchaError}<p class="mt-1 text-xs text-red-600">{sendCodeCaptchaError}</p>{/if}
            </div>
          {/if}
          {#if enableTenant}
            <div>
              <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{$t('租户编码')}</label>
              <input class="input" type="text" bind:value={tenantCode} placeholder={$t('请输入租户编码')} />
            </div>
          {/if}
          <button class="btn btn-primary w-full" type="submit" disabled={codeLoading}>{codeLoading ? $t('登录中...') : $t('登录')}</button>
        </form>
      {/if}

      <div class="mt-3 flex justify-between text-sm">
        {#if forgotEnabled}
          <a style="color: var(--primary)" href="/forgot-password">{$t('忘记密码？')}</a>
        {:else}
          <span></span>
        {/if}
        {#if registerEnabled}
          <a style="color: var(--primary)" href="/register">{$t('注册账号')}</a>
        {/if}
      </div>

      {#if loginConfig?.oauth?.length}
        <div class="mt-6">
          <div class="relative">
            <div class="absolute inset-0 flex items-center"><div class="w-full border-t" style="border-color: var(--border)"></div></div>
            <div class="relative flex justify-center text-sm"><span class="px-2" style="background: var(--bg); color: var(--text-secondary)">{$t('第三方登录')}</span></div>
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
            <div>{@html sanitizeHtml(site.copyright)}</div>
          {/if}
          {#if site.registration}
            <a href="https://www.beianx.cn/" target="_blank" rel="noopener noreferrer" class="hover:underline">{site.registration}</a>
          {/if}
        </div>
      {/if}
    </div>
  </div>
  </div>
</div>

<!-- MFA 二步验证 -->
{#if mfaVisible}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <form class="card w-full max-w-sm m-4" onsubmit={submitMfa}>
      <h3 class="mb-2 text-lg font-bold">{$t('二步验证')}</h3>
      <p class="mb-4 text-sm" style="color: var(--text-secondary)">{$t('请输入 Authenticator 验证码或备用码')}</p>
      {#if mfaError}
        <div role="alert" class="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{mfaError}</div>
      {/if}
      <input class="input" type="text" bind:value={mfaCode} placeholder={$t('请输入验证码')} autocomplete="one-time-code" />
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="btn btn-outline" onclick={() => (mfaVisible = false)}>{$t('取消')}</button>
        <button type="submit" class="btn btn-primary" disabled={mfaLoading}>{mfaLoading ? $t('验证中...') : $t('验证')}</button>
      </div>
    </form>
  </div>
{/if}

<style>
  .login-page {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(420px, 0.9fr);
    min-height: 100vh;
    background-color: var(--bg-page);
    background-size: cover;
    background-position: center;
  }
  .login-page.has-bg {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
  }
  .login-page.has-bg .login-brand {
    display: none;
  }
  .login-brand {
    display: flex;
    flex-direction: column;
    gap: 24px;
    padding: 56px 48px 40px;
    color: #fff;
    background: linear-gradient(150deg, #6366f1 0%, #4f46e5 55%, #4338ca 100%);
  }
  .login-brand-title {
    margin: 8px 0 0;
    font-size: 30px;
    line-height: 1.3;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .login-brand-slogan {
    margin: 0;
    max-width: 480px;
    font-size: 15px;
    line-height: 1.7;
    color: rgba(255, 255, 255, 0.86);
  }
  .login-brand-features {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .login-brand-features li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 13px;
    line-height: 1.55;
    color: rgba(255, 255, 255, 0.9);
  }
  .login-brand-features :global(svg) {
    margin-top: 2px;
    flex: 0 0 auto;
  }
  .login-brand-foot {
    margin-top: auto;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.6);
  }
  .login-panel {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
  }
  @media (max-width: 900px) {
    .login-page {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .login-brand {
      display: none;
    }
    .login-panel {
      flex-direction: column;
      gap: 8px;
    }
    .login-panel > .absolute {
      position: static;
      align-self: flex-end;
    }
  }
</style>
