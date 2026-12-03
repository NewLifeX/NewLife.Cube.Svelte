<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { getApi } from '$lib/api';
  import { siteTitle } from '$lib/stores/app';
  import { logout } from '$lib/stores/user';
  import { toast } from '$lib/stores/toast';
  import { validatePassword, validatePasswordConfirm } from '$lib/utils/password';
  import { errorMessage } from '$lib/utils/form';
  import type { BindsResult, LoginConfig, UserInfo } from '@newlifex/cube';

  let loading = $state(false);
  let profile = $state<UserInfo | null>(null);
  let config = $state<LoginConfig | null>(null);
  let binds = $state<BindsResult | null>(null);

  // 联系方式验证
  let contactChannel = $state<'mail' | 'sms'>('mail');
  let contactAccount = $state('');
  let contactCode = $state('');
  let contactCountdown = $state(0);
  let verifying = $state(false);
  let contactTimer: ReturnType<typeof setInterval> | null = null;

  // 修改密码
  let oldPassword = $state('');
  let newPassword = $state('');
  let newPassword2 = $state('');
  let passwordError = $state('');
  let changing = $state(false);

  // MFA
  let mfaAvailable = $state(false);
  let mfaEnabled = $state(false);
  let mfaSetupVisible = $state(false);
  let mfaDisableVisible = $state(false);
  let mfaSecret = $state('');
  let mfaQrCodeUri = $state('');
  let mfaCode = $state('');
  let mfaActivating = $state(false);
  let mfaDisabling = $state(false);

  // 注销
  let closeVisible = $state(false);
  let closing = $state(false);

  onMount(load);

  onDestroy(() => {
    if (contactTimer) clearInterval(contactTimer);
  });

  async function load() {
    loading = true;
    try {
      const [profileRes, configRes, bindsRes, statusRes] = await Promise.all([
        getApi().user.profile(),
        getApi().user.getLoginConfig().catch(() => null),
        getApi().user.binds().catch(() => null),
        getApi().user.mfaStatus().catch(() => null),
      ]);
      profile = profileRes?.data ?? null;
      config = configRes?.data ?? null;
      binds = bindsRes?.data ?? null;
      mfaAvailable = statusRes?.data?.available ?? config?.security?.mfaAvailable ?? false;
      mfaEnabled = statusRes?.data?.enabled ?? false;
    } catch (e) {
      toast.error(errorMessage(e, '安全信息加载失败'));
    } finally {
      loading = false;
    }
  }

  async function sendContactCode() {
    if (!contactAccount) {
      toast.warning('请输入邮箱或手机号');
      return;
    }
    try {
      await getApi().user.sendCode({
        channel: contactChannel === 'mail' ? 'Mail' : 'Sms',
        username: contactAccount,
        action: 'bind',
      });
      toast.success('验证码已发送');
      contactCountdown = 60;
      if (contactTimer) clearInterval(contactTimer);
      contactTimer = setInterval(() => {
        contactCountdown -= 1;
        if (contactCountdown <= 0 && contactTimer) {
          clearInterval(contactTimer);
          contactTimer = null;
        }
      }, 1000);
    } catch (e) {
      toast.error(errorMessage(e, '发送失败'));
    }
  }

  async function verifyContact() {
    if (!contactAccount || !contactCode) {
      toast.warning('请填写新账号与验证码');
      return;
    }
    verifying = true;
    try {
      await getApi().user.verifyContact({ channel: contactChannel, account: contactAccount, code: contactCode });
      toast.success('联系方式已验证');
      contactCode = '';
      await load();
    } catch (e) {
      toast.error(errorMessage(e, '验证失败'));
    } finally {
      verifying = false;
    }
  }

  async function changePassword(event: Event) {
    event.preventDefault();
    passwordError = '';
    const ruleError = validatePassword(newPassword, config?.security);
    if (ruleError) {
      passwordError = ruleError;
      return;
    }
    const confirmError = validatePasswordConfirm(newPassword, newPassword2);
    if (confirmError) {
      passwordError = confirmError;
      return;
    }
    changing = true;
    try {
      await getApi().user.changePassword({ oldPassword, newPassword, newPassword2 });
      toast.success('密码修改成功');
      oldPassword = '';
      newPassword = '';
      newPassword2 = '';
    } catch (e) {
      passwordError = errorMessage(e, '修改失败');
    } finally {
      changing = false;
    }
  }

  async function startMfaSetup() {
    try {
      const res = await getApi().user.mfaSetup();
      if (!res?.data) {
        toast.error(res?.message || '初始化失败');
        return;
      }
      mfaSecret = res.data.secret;
      mfaQrCodeUri = res.data.qrCodeUri;
      mfaCode = '';
      mfaSetupVisible = true;
    } catch (e) {
      toast.error(errorMessage(e, '初始化失败'));
    }
  }

  async function activateMfa() {
    if (!mfaCode) {
      toast.warning('请输入验证码');
      return;
    }
    mfaActivating = true;
    try {
      const res = await getApi().user.mfaActivate(mfaCode);
      mfaSetupVisible = false;
      mfaEnabled = true;
      const codes = (res?.data as { backupCodes?: string[] } | undefined)?.backupCodes ?? [];
      toast.success(codes.length ? `二步验证已启用，备用码：${codes.join('、')}` : '二步验证已启用');
    } catch (e) {
      toast.error(errorMessage(e, '启用失败'));
    } finally {
      mfaActivating = false;
    }
  }

  async function disableMfa() {
    if (!mfaCode) {
      toast.warning('请输入验证码');
      return;
    }
    mfaDisabling = true;
    try {
      await getApi().user.mfaDisable(mfaCode);
      mfaEnabled = false;
      mfaCode = '';
      mfaDisableVisible = false;
      toast.success('二步验证已禁用');
    } catch (e) {
      toast.error(errorMessage(e, '禁用失败'));
    } finally {
      mfaDisabling = false;
    }
  }

  async function unbind(provider?: string) {
    if (!provider) return;
    try {
      await getApi().user.unbind(provider);
      toast.success('已解绑');
      await load();
    } catch (e) {
      toast.error(errorMessage(e, '解绑失败'));
    }
  }

  async function closeAccount() {
    closing = true;
    try {
      await getApi().user.closeAccount();
      await logout();
      toast.success('账号已注销');
      await goto('/login', { replaceState: true });
    } catch (e) {
      toast.error(errorMessage(e, '注销失败'));
    } finally {
      closing = false;
      closeVisible = false;
    }
  }
</script>

<svelte:head>
  <title>安全设置 - {$siteTitle}</title>
</svelte:head>

<div class="mx-auto max-w-4xl space-y-4">
  <div class="card">
    <h2 class="mb-4 text-xl font-bold">账号安全</h2>
    {#if loading}
      <p class="py-8 text-center text-sm" style="color: var(--text-secondary)">正在加载…</p>
    {:else}
      <dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div class="flex items-center gap-2 text-sm"><dt class="w-20" style="color: var(--text-secondary)">用户名</dt><dd>{profile?.name || '-'}</dd></div>
        <div class="flex items-center gap-2 text-sm"><dt class="w-20" style="color: var(--text-secondary)">角色</dt><dd>{profile?.roleName || '-'}</dd></div>
        <div class="flex items-center gap-2 text-sm">
          <dt class="w-20" style="color: var(--text-secondary)">邮箱</dt>
          <dd>{profile?.mail || '未绑定'}</dd>
          {#if profile?.mail}
            <span class="rounded px-1.5 py-0.5 text-xs" style="background: {profile.mailVerified ? '#dcfce7' : '#fef3c7'}; color: {profile.mailVerified ? '#15803d' : '#b45309'}">
              {profile.mailVerified ? '已验证' : '未验证'}
            </span>
          {/if}
        </div>
        <div class="flex items-center gap-2 text-sm">
          <dt class="w-20" style="color: var(--text-secondary)">手机</dt>
          <dd>{profile?.mobile || '未绑定'}</dd>
          {#if profile?.mobile}
            <span class="rounded px-1.5 py-0.5 text-xs" style="background: {profile.mobileVerified ? '#dcfce7' : '#fef3c7'}; color: {profile.mobileVerified ? '#15803d' : '#b45309'}">
              {profile.mobileVerified ? '已验证' : '未验证'}
            </span>
          {/if}
        </div>
      </dl>

      <h3 class="mb-3 mt-6 text-base font-semibold">验证 / 更换联系方式</h3>
      <div class="flex flex-wrap items-end gap-2">
        <div>
          <label class="mb-1 block text-xs" style="color: var(--text-secondary)">渠道</label>
          <select class="input w-28" bind:value={contactChannel}>
            <option value="mail">邮箱</option>
            <option value="sms">手机</option>
          </select>
        </div>
        <div>
          <label class="mb-1 block text-xs" style="color: var(--text-secondary)">新账号</label>
          <input class="input w-56" type="text" bind:value={contactAccount} placeholder="请输入邮箱或手机号" />
        </div>
        <div>
          <label class="mb-1 block text-xs" style="color: var(--text-secondary)">验证码</label>
          <div class="flex gap-2">
            <input class="input w-28" type="text" bind:value={contactCode} placeholder="验证码" autocomplete="one-time-code" />
            <button type="button" class="btn btn-outline whitespace-nowrap" disabled={contactCountdown > 0} onclick={sendContactCode}>
              {contactCountdown > 0 ? `${contactCountdown}s` : '获取验证码'}
            </button>
          </div>
        </div>
        <button type="button" class="btn btn-primary" disabled={verifying} onclick={verifyContact}>{verifying ? '提交中...' : '提交验证'}</button>
      </div>
    {/if}
  </div>

  <div class="card">
    <h3 class="mb-3 text-base font-semibold">修改密码</h3>
    {#if passwordError}
      <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{passwordError}</div>
    {/if}
    <form class="grid grid-cols-1 gap-3 sm:grid-cols-3" onsubmit={changePassword}>
      <div>
        <label class="mb-1 block text-xs" style="color: var(--text-secondary)">原密码</label>
        <input class="input" type="password" bind:value={oldPassword} placeholder="SSO 登录可留空" autocomplete="current-password" data-testid="security-old-password" />
      </div>
      <div>
        <label class="mb-1 block text-xs" style="color: var(--text-secondary)">新密码</label>
        <input class="input" type="password" bind:value={newPassword} autocomplete="new-password" data-testid="security-new-password" />
      </div>
      <div>
        <label class="mb-1 block text-xs" style="color: var(--text-secondary)">确认新密码</label>
        <input class="input" type="password" bind:value={newPassword2} autocomplete="new-password" data-testid="security-confirm-password" />
      </div>
      <div class="sm:col-span-3">
        <button class="btn btn-primary" type="submit" disabled={changing} data-testid="security-change-password">{changing ? '提交中...' : '修改密码'}</button>
      </div>
    </form>
  </div>

  <div class="card">
    <h3 class="mb-3 text-base font-semibold">二步验证（MFA）</h3>
    {#if !mfaAvailable}
      <p class="text-sm" style="color: var(--text-secondary)">站点未开放二步验证</p>
    {:else}
      <div class="flex flex-wrap items-center gap-3 text-sm">
        <span>状态：</span>
        <span class="rounded px-1.5 py-0.5 text-xs" style="background: {mfaEnabled ? '#dcfce7' : '#f3f4f6'}; color: {mfaEnabled ? '#15803d' : '#4b5563'}">{mfaEnabled ? '已开启' : '未开启'}</span>
        {#if mfaEnabled}
          <button type="button" class="btn btn-danger btn-sm" onclick={() => { mfaCode = ''; mfaDisableVisible = true; }}>禁用</button>
        {:else}
          <button type="button" class="btn btn-primary btn-sm" onclick={startMfaSetup}>启用</button>
        {/if}
      </div>
    {/if}
  </div>

  <div class="card">
    <h3 class="mb-3 text-base font-semibold">第三方账号绑定</h3>
    {#if binds?.connects?.length}
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b" style="border-color: var(--border); color: var(--text-secondary)">
            <th class="py-2 text-left font-medium">平台</th>
            <th class="py-2 text-left font-medium">昵称</th>
            <th class="py-2 text-left font-medium">绑定时间</th>
            <th class="py-2 text-left font-medium">操作</th>
          </tr>
        </thead>
        <tbody>
          {#each binds.connects as item}
            <tr class="border-b" style="border-color: var(--border)">
              <td class="py-2">{item.provider}</td>
              <td class="py-2">{item.nickName || '-'}</td>
              <td class="py-2">{item.createTime || '-'}</td>
              <td class="py-2"><button type="button" class="text-red-600 hover:underline" onclick={() => unbind(item.provider)}>解绑</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="text-sm" style="color: var(--text-secondary)">暂无已绑定账号</p>
    {/if}
    {#if binds?.oAuthItems?.length}
      <div class="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span style="color: var(--text-secondary)">可绑定平台：</span>
        {#each binds.oAuthItems as platform}
          <button type="button" class="rounded border px-2 py-1 text-xs" style="border-color: var(--border)" onclick={() => goto(`/Sso/Login/${encodeURIComponent(String(platform.name ?? ''))}?r=${encodeURIComponent('/account/security')}`)}>
            {platform.nickName || platform.name}
          </button>
        {/each}
      </div>
    {/if}
  </div>

  <div class="card" style="border-color: #fca5a5">
    <h3 class="mb-2 text-base font-semibold" style="color: #b91c1c">注销账号</h3>
    <p class="mb-3 text-sm" style="color: var(--text-secondary)">注销账号不可恢复：账号将被禁用，个性化数据将被清空。</p>
    <button type="button" class="btn btn-danger btn-sm" onclick={() => (closeVisible = true)} data-testid="security-close-account">注销账号</button>
  </div>
</div>

<!-- MFA 启用 -->
{#if mfaSetupVisible}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-lg">
      <h3 class="mb-2 text-lg font-bold">启用二步验证</h3>
      <p class="mb-3 text-sm" style="color: var(--text-secondary)">使用 Authenticator App 扫描或手动录入密钥后，输入第一个验证码完成启用。</p>
      <dl class="mb-3 space-y-1 text-sm">
        <div class="flex gap-2"><dt class="w-20" style="color: var(--text-secondary)">密钥</dt><dd class="break-all">{mfaSecret}</dd></div>
        <div class="flex gap-2"><dt class="w-20" style="color: var(--text-secondary)">二维码 URI</dt><dd class="break-all">{mfaQrCodeUri}</dd></div>
      </dl>
      <input class="input" type="text" bind:value={mfaCode} placeholder="请输入 6 位验证码" autocomplete="one-time-code" />
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="btn btn-outline" onclick={() => (mfaSetupVisible = false)}>取消</button>
        <button type="button" class="btn btn-primary" disabled={mfaActivating} onclick={activateMfa}>{mfaActivating ? '启用中...' : '确认启用'}</button>
      </div>
    </div>
  </div>
{/if}

<!-- MFA 禁用 -->
{#if mfaDisableVisible}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">禁用二步验证</h3>
      <input class="input" type="text" bind:value={mfaCode} placeholder="请输入当前验证码" autocomplete="one-time-code" />
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="btn btn-outline" onclick={() => (mfaDisableVisible = false)}>取消</button>
        <button type="button" class="btn btn-danger" disabled={mfaDisabling} onclick={disableMfa}>{mfaDisabling ? '提交中...' : '确认禁用'}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 注销确认 -->
{#if closeVisible}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">注销账号</h3>
      <p class="mb-4 text-sm" style="color: var(--text-secondary)">注销后账号将被禁用且数据不可恢复，确认继续？</p>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn btn-outline" onclick={() => (closeVisible = false)}>取消</button>
        <button type="button" class="btn btn-danger" disabled={closing} onclick={closeAccount}>{closing ? '注销中...' : '确认注销'}</button>
      </div>
    </div>
  </div>
{/if}
