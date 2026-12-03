import { createCubeApi, type CubeApi } from '@newlifex/cube';
import { languageHeaders } from '$lib/utils/language';
import { tenantHeaders } from '$lib/utils/tenant';
import { isAuthPath } from '$lib/utils/redirect';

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
 */
export function getApi(): CubeApi {
  if (!api) {
    api = createCubeApi({
      baseURL: '',
      additionalRequestHeaders: () => ({ ...languageHeaders(), ...tenantHeaders() }),
      onUnauthorized: handleUnauthorized,
    });
  }
  return api;
}
