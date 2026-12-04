/**
 * 文件下载。
 *
 * 导出接口是文件流，不能走 axios 的统一 JSON 解析。这里用 fetch 携带
 * `Authorization` 与语言/租户头，失败时解析统一信封并抛出可展示的错误。
 */
import { getApi } from '#lib/api.ts';
import { languageHeaders } from '#lib/utils/language.ts';
import { tenantHeaders } from '#lib/utils/tenant.ts';
import { filenameFromDisposition, saveBlob } from '#lib/utils/upload.ts';
import { tx } from './i18n.ts';

/** 格式 → 扩展名 */
const EXTENSIONS: Record<string, string> = {
  Excel: 'xlsx',
  Csv: 'csv',
  Json: 'json',
  Xml: 'xml',
  Zip: 'zip',
};

/** 从实体路径生成兜底文件名：/School/Student → Student-20261204.xlsx */
export function fallbackExportName(type: string, format: string): string {
  const entity = String(type ?? '')
    .split('/')
    .filter(Boolean)
    .pop() || 'export';
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `${entity}-${stamp}.${EXTENSIONS[format] ?? 'dat'}`;
}

/**
 * 下载导出文件。
 *
 * @param url 导出地址（`api.page.getExportUrl`）
 * @param format 导出格式
 * @param fallbackType 实体路径，用于兜底文件名
 * @returns 实际文件名
 */
export async function downloadExport(url: string, format: string, fallbackType: string): Promise<string> {
  const api = getApi();
  const token = api.tokenManager.getToken();
  const response = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: {
      ...(token ? { Authorization: token } : {}),
      ...languageHeaders(),
      ...tenantHeaders(),
    },
  });

  if (!response.ok) {
    throw new Error(tx('导出失败（HTTP {0}）', response.status));
  }

  const contentType = response.headers.get('content-type') ?? '';
  const disposition = response.headers.get('content-disposition') ?? '';
  // Json 导出本身就是 application/json，只有缺少下载文件名时才按业务错误信封处理
  if (contentType.includes('application/json') && !/attachment/i.test(disposition)) {
    // 后端封装了业务错误：统一信封 { code, message }
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message || tx('导出失败'));
  }

  const blob = await response.blob();
  const name = filenameFromDisposition(disposition) || fallbackExportName(fallbackType, format);
  saveBlob(blob, name);
  return name;
}
