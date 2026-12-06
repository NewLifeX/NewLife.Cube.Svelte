import { writable, derived, get } from 'svelte/store';
import { getApi } from '#lib/api.ts';
import type { LoginResult, MenuItem, PasswordLoginOptions, TenantItem, UserInfo } from '@newlifex/cube';
import { getMenuPermission as resolveMenuPermission } from '@newlifex/cube';
import { tx } from '../utils/i18n.ts';
import { apiErrorMessage, switchTenant as switchTenantRequest } from '../utils/myTenants.ts';

export const user = writable<UserInfo | null>(null);
export const menus = writable<MenuItem[]>([]);
export const isLoggedIn = derived(user, ($u) => !!$u);
export const displayName = derived(user, ($u) => $u?.displayName || $u?.name || '');
export const avatar = derived(user, ($u) => $u?.avatar || '');
export const tenants = derived(user, ($u) => ($u?.tenants ?? []) as TenantItem[]);

/** 获取指定路径的菜单权限 */
export function getMenuPermission(path: string): Record<string, string> {
  return resolveMenuPermission(get(menus), path);
}

/** 登录结果：页面据此区分 MFA / 待激活 / 失败 */
export interface LoginOutcome {
  /** 是否已拿到访问令牌 */
  ok: boolean;
  /** 后端消息或本地兜底文案 */
  message: string;
  /** 登录数据 */
  data?: LoginResult | null;
  /** MFA 令牌（message 命中 mfa_required:xxx 时提取） */
  mfaToken?: string;
  /** 是否待激活 */
  pendingActivation?: boolean;
  /** 已发送激活的渠道 */
  channels?: string[];
  /** 业务错误码（429=限流，403=禁止） */
  code?: number;
}

/** 从异常提取业务错误码 */
function errorCode(error: unknown): number | undefined {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'number' ? code : undefined;
}

/**
 * 密码登录（自动 RSA 挑战加密 + 验证码 + 记住登录态）。
 *
 * 共享包会在成功时写入令牌；本函数只负责解析 MFA / 待激活等业务分支并加载用户资料。
 *
 * @param username 用户名
 * @param password 原始密码
 * @param opts 验证码与记住登录态
 * @returns 登录结果
 */
export async function login(username: string, password: string, opts?: PasswordLoginOptions): Promise<LoginOutcome> {
  try {
    const res = await getApi().user.loginWithPassword(username, password, opts);
    const data = (res?.data ?? null) as LoginResult | null;
    const message = res?.message ?? '';

    const mfaToken = /mfa_required:(\S+)/.exec(message)?.[1];
    if (mfaToken) return { ok: false, message, data, mfaToken };

    if (data?.pendingActivation) {
      return { ok: false, message: message || tx('账号尚未激活，请先完成激活后再登录'), data, pendingActivation: true, channels: data.channels };
    }

    if (data?.accessToken) {
      // loginWithPassword 只负责请求，令牌持久化由皮肤写入
      getApi().tokenManager.setToken(data.accessToken, data.expireIn);
      await fetchUserInfo();
      return { ok: true, message: message || tx('登录成功'), data };
    }

    return { ok: false, message: message || tx('用户名或密码错误'), data };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : tx('登录失败，请稍后重试'), code: errorCode(error) };
  }
}

/** 验证码登录（手机 / 邮箱） */
export async function loginByCode(
  username: string,
  code: string,
  category: 'mobile' | 'mail',
): Promise<LoginOutcome> {
  try {
    const res = await getApi().user.login({ username, password: code, category });
    const data = (res?.data ?? null) as LoginResult | null;
    const message = res?.message ?? '';
    if (data?.accessToken) {
      getApi().tokenManager.setToken(data.accessToken, data.expireIn);
      await fetchUserInfo();
      return { ok: true, message: message || tx('登录成功'), data };
    }
    if (data?.pendingActivation) {
      return { ok: false, message: message || tx('账号尚未激活，请先完成激活后再登录'), data, pendingActivation: true, channels: data.channels };
    }
    return { ok: false, message: message || tx('登录失败'), data };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : tx('登录失败，请稍后重试'), code: errorCode(error) };
  }
}

/** 完成 MFA 二步验证 */
export async function verifyMfa(mfaToken: string, code: string): Promise<LoginOutcome> {
  try {
    const res = await getApi().user.mfaVerify({ mfaToken, code });
    const data = res?.data ?? null;
    if (data?.accessToken) {
      getApi().tokenManager.setToken(data.accessToken, data.expireIn);
      await fetchUserInfo();
      return { ok: true, message: res?.message || tx('登录成功'), data };
    }
    return { ok: false, message: res?.message || tx('验证码错误'), data };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : tx('验证失败'), data: null };
  }
}

export async function logout() {
  try {
    await getApi().user.logout();
  } catch {
    /* 接口失败也要清理本地状态 */
  }
  getApi().tokenManager.clearToken();
  user.set(null);
  menus.set([]);
}

/** 切换租户结果：成功时整页刷新，失败时由调用方展示服务端原因 */
export interface TenantSwitchResult {
  ok: boolean;
  message?: string;
}

/** 切换租户：成功后需要整页刷新（菜单与数据随租户变化）。租户码同步由共享工具负责 */
export async function switchTenant(tenantId: number): Promise<TenantSwitchResult> {
  try {
    const tenantCode = get(user)?.tenants?.find((item) => item.id === tenantId)?.code;
    await switchTenantRequest(tenantId, tenantCode);
    await fetchUserInfo();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: apiErrorMessage(e, tx('切换失败')) };
  }
}

export async function fetchUserInfo() {
  try {
    const res = await getApi().user.info();
    if (res?.data) user.set(res.data);
    return res?.data ?? null;
  } catch {
    return null;
  }
}

export async function fetchMenus() {
  try {
    const res = await getApi().menu.getMenuTree();
    if (res?.data) menus.set(res.data);
  } catch {
    /* 菜单加载失败时保留空菜单，由页面提示 */
  }
}
