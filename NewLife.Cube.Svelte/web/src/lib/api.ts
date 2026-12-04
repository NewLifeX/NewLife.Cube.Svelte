import { createCubeApi, type CubeApi } from '@newlifex/cube';
import { languageHeaders } from '#lib/utils/language.ts';
import { tenantHeaders } from '#lib/utils/tenant.ts';
import { isAuthPath } from '#lib/utils/redirect.ts';

let api: CubeApi | null = null;

/** 令牌失效时回到登录页，并携带当前地址供登录后回跳 */
function handleUnauthorized() {
  if (typeof window === 'undefined') return;
  const path = window.location.pathname + window.location.search;
  if (isAuthPath(path)) return;
  window.location.assign('/login?redirect=' + encodeURIComponent(path));
}

/**
 * 共享 API 客户端。
 *
 * 语言与租户请求头统一由这里注入，页面组件不再各自拼装。
 * 401 由共享包统一清理令牌并回登录页；403/429 通过全局事件交给 ToastHost 提示，不打断当前页面。
 */
export function getApi(): CubeApi {
  if (!api) {
    api = createCubeApi({
      baseURL: '',
      additionalRequestHeaders: () => ({ ...languageHeaders(), ...tenantHeaders() }),
      onUnauthorized: handleUnauthorized,
      onBusinessError: (code, message) => {
        if (code === 403) emitGlobal('cube:forbidden', message);
        else if (code === 429) emitGlobal('cube:rate-limited', message);
      },
      onResponseError: (info) => {
        if (info.status === 403) emitGlobal('cube:forbidden', info.message);
        else if (info.status === 429) emitGlobal('cube:rate-limited', info.message);
      },
    });
  }
  return api;
}

/** 派发全局提示事件；SSR 下静默 */
function emitGlobal(type: string, message: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(type, { detail: { message } }));
}
