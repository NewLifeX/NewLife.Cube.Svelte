/**
 * 文件管理 HTTP 请求链。
 *
 * 页面所有文件动作都经这里发请求并校验响应：
 * 1. 非 2xx 一律失败；
 * 2. 动作响应必须是含数字 code 的 Cube JSON 信封，code 非 0 失败；
 * 3. 下载只接受带 attachment 的响应或 application/octet-stream，避免把错误 HTML 当文件保存。
 */
import { tx } from './i18n.ts'
import { buildFileActionUrl, buildFileUploadBody } from './fileRequest.ts'
import { filenameFromDisposition } from './upload.ts'

/** 请求上下文；测试可注入 fetch 与令牌 */
export interface FileRequestContext {
  /** 访问令牌 */
  token?: string | null
  /** fetch 实现，缺省使用全局 fetch */
  fetchImpl?: typeof fetch
}

/** Cube 统一响应信封 */
interface CubeEnvelope {
  code?: number | string
  message?: string
  data?: unknown
}

/** 下载结果 */
export interface DownloadedFile {
  /** 文件内容 */
  blob: Blob
  /** Content-Disposition 中的文件名；缺失时为空串 */
  filename: string
}

function authHeaders(context: FileRequestContext): Record<string, string> {
  return context.token ? { Authorization: context.token } : {}
}

async function parseJson(response: Response): Promise<CubeEnvelope | null> {
  return (await response.json().catch(() => null)) as CubeEnvelope | null
}

function messageOf(json: CubeEnvelope | null, fallback: string): string {
  return json?.message || fallback
}

/** 动作响应校验：非 2xx、非 JSON 信封、缺失 code、非零 code 均失败 */
async function readActionResponse(response: Response): Promise<unknown> {
  const json = await parseJson(response)
  if (!response.ok) throw new Error(messageOf(json, `HTTP ${response.status}`))
  if (json?.code === undefined || json.code === null) throw new Error(messageOf(json, tx('操作响应格式不正确')))
  if (Number(json.code) !== 0) throw new Error(messageOf(json, tx('操作失败')))
  return json.data
}

/**
 * 发送无文件体的文件动作请求。
 *
 * @param url 动作接口地址
 * @param params 简单参数（拼查询串）
 * @param context 请求上下文
 * @returns 响应 data
 */
export async function postFileAction(
  url: string,
  params: Record<string, string>,
  context: FileRequestContext = {},
): Promise<unknown> {
  const fetcher = context.fetchImpl ?? fetch
  const response = await fetcher(buildFileActionUrl(url, params), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(context),
  })
  return readActionResponse(response)
}

/**
 * 上传文件：简单参数走查询串，文件本体走 multipart。
 *
 * @param url 上传接口地址
 * @param params 简单参数（拼查询串）
 * @param file 待上传文件
 * @param context 请求上下文
 * @returns 响应 data
 */
export async function postFileUpload(
  url: string,
  params: Record<string, string>,
  file: File,
  context: FileRequestContext = {},
): Promise<unknown> {
  const fetcher = context.fetchImpl ?? fetch
  const response = await fetcher(buildFileActionUrl(url, params), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(context),
    body: buildFileUploadBody(file),
  })
  return readActionResponse(response)
}

/**
 * 下载文件。
 *
 * 只有带 attachment 的 Content-Disposition，或明确的二进制类型才视为文件；
 * 避免 HTTP 200 登录页/错误页 HTML 被保存成文件，同时保留合法 JSON/图片等附件类型。
 *
 * @param url 下载接口地址
 * @param params 简单参数（拼查询串）
 * @param context 请求上下文
 * @returns 文件内容与文件名
 */
export async function downloadFile(
  url: string,
  params: Record<string, string>,
  context: FileRequestContext = {},
): Promise<DownloadedFile> {
  const fetcher = context.fetchImpl ?? fetch
  const response = await fetcher(buildFileActionUrl(url, params), {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(context),
  })

  const disposition = response.headers.get('content-disposition') ?? ''
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase().split(';')[0].trim()

  if (!response.ok) {
    const json = await parseJson(response)
    throw new Error(messageOf(json, `HTTP ${response.status}`))
  }

  if (/(^|;)\s*attachment(\s*;|$)/i.test(disposition)) {
    return { blob: await response.blob(), filename: filenameFromDisposition(disposition) }
  }

  if (contentType === 'application/json') {
    const json = await parseJson(response)
    if (json?.code !== undefined && json.code !== null && Number(json.code) !== 0) {
      throw new Error(messageOf(json, tx('操作失败')))
    }
    throw new Error(tx('下载响应不是文件'))
  }

  if (contentType === 'application/octet-stream' || contentType === 'binary/octet-stream') {
    return { blob: await response.blob(), filename: filenameFromDisposition(disposition) }
  }

  throw new Error(tx('下载响应不是文件'))
}
