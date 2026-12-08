// 文件管理页面请求链测试：页面直接使用这些函数，覆盖 HTTP 状态、Cube 信封、HTML 下载与复制失败
import { describe, expect, it } from 'vitest'
import { downloadFile, postFileAction, postFileUpload } from '#lib/utils/fileHttp.ts'
import { copyFileEntry, type FileClipboardTransport } from '#lib/utils/fileClipboard.ts'

interface FetchCall {
  url: string
  init?: RequestInit
}

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: FetchCall[] = []
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    return handler(url, init)
  }) as typeof fetch
  return { impl, calls }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function htmlResponse(status = 200) {
  return new Response('<html><body>login</body></html>', {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })
}

function fileResponse(body: string, type: string, disposition?: string) {
  const headers: Record<string, string> = { 'content-type': type }
  if (disposition) headers['content-disposition'] = disposition
  return new Response(new Blob([body], { type }), { status: 200, headers })
}

const context = (fetchImpl: typeof fetch) => ({ fetchImpl, token: 'token-1' })

describe('文件管理页面请求链', () => {
  it('成功动作使用 POST、查询参数和令牌，并返回 data', async () => {
    const { impl, calls } = fakeFetch(() => jsonResponse({ code: 0, data: { ok: true } }))
    await expect(postFileAction('/api/Admin/File/Delete', { r: 'docs/a b.txt' }, context(impl))).resolves.toEqual({
      ok: true,
    })
    expect(calls[0].url).toBe('/api/Admin/File/Delete?r=docs%2Fa+b.txt')
    expect(calls[0].init?.method).toBe('POST')
    expect(calls[0].init?.headers).toEqual({ Authorization: 'token-1' })
  })

  it('HTTP 502 JSON 即使没有 code 也必须失败', async () => {
    const { impl } = fakeFetch(() => jsonResponse({ message: 'Bad Gateway' }, 502))
    await expect(postFileAction('/api/Admin/File/Copy', { r: '', f: 'a.txt' }, context(impl))).rejects.toThrow(
      'Bad Gateway',
    )
  })

  it('HTTP 200 JSON 缺少 code 或 code 非 0 必须失败', async () => {
    const missing = fakeFetch(() => jsonResponse({ message: 'Missing code' }))
    await expect(postFileAction('/api/Admin/File/Copy', { r: '', f: 'a.txt' }, context(missing.impl))).rejects.toThrow(
      'Missing code',
    )

    const failed = fakeFetch(() => jsonResponse({ code: 500, message: 'Copy failed' }))
    await expect(postFileAction('/api/Admin/File/Copy', { r: '', f: 'a.txt' }, context(failed.impl))).rejects.toThrow(
      'Copy failed',
    )
  })

  it('HTTP 200 HTML 和权限拒绝都必须失败', async () => {
    const html = fakeFetch(() => htmlResponse())
    await expect(postFileAction('/api/Admin/File/Delete', { r: 'a.txt' }, context(html.impl))).rejects.toThrow()

    const denied = fakeFetch(() => jsonResponse({ code: 403, message: 'No permission' }, 403))
    await expect(postFileAction('/api/Admin/File/Delete', { r: 'a.txt' }, context(denied.impl))).rejects.toThrow(
      'No permission',
    )
  })

  it('上传把文件放 multipart，路径只放查询串', async () => {
    const file = new File(['hello'], 'upload-me.txt', { type: 'text/plain' })
    const { impl, calls } = fakeFetch(() => jsonResponse({ code: 0, data: 'ok' }))
    await expect(postFileUpload('/api/Admin/File/Upload', { r: 'docs' }, file, context(impl))).resolves.toBe('ok')
    expect(calls[0].url).toBe('/api/Admin/File/Upload?r=docs')
    const body = calls[0].init?.body as FormData
    expect(body.get('r')).toBeNull()
    expect(body.get('file')).toBe(file)
  })

  it('下载 HTTP 200 HTML 或无文件标识的响应必须失败', async () => {
    const html = fakeFetch(() => htmlResponse())
    await expect(
      downloadFile('/api/Admin/File/Download', { r: 'a.txt' }, context(html.impl)),
    ).rejects.toThrow()

    const plain = fakeFetch(() => fileResponse('not a file', 'text/plain'))
    await expect(
      downloadFile('/api/Admin/File/Download', { r: 'a.txt' }, context(plain.impl)),
    ).rejects.toThrow()
  })

  it('下载接受 attachment 的真实文件类型和 octet-stream', async () => {
    const pdf = fakeFetch(() =>
      fileResponse('pdf-data', 'application/pdf', 'attachment; filename="a.pdf"'),
    )
    const pdfFile = await downloadFile('/api/Admin/File/Download', { r: 'a.pdf' }, context(pdf.impl))
    expect(pdfFile.filename).toBe('a.pdf')
    expect(await pdfFile.blob.text()).toBe('pdf-data')

    const binary = fakeFetch(() =>
      fileResponse('hello', 'application/octet-stream', 'attachment; filename="a.txt"'),
    )
    const binaryFile = await downloadFile('/api/Admin/File/Download', { r: 'a.txt' }, context(binary.impl))
    expect(binaryFile.filename).toBe('a.txt')
    expect(await binaryFile.blob.text()).toBe('hello')
  })

  it('下载遇到 JSON 错误信封或非 2xx 必须失败', async () => {
    const cubeError = fakeFetch(() => jsonResponse({ code: 500, message: 'File not found' }))
    await expect(
      downloadFile('/api/Admin/File/Download', { r: 'x.txt' }, context(cubeError.impl)),
    ).rejects.toThrow('File not found')

    const denied = fakeFetch(() => jsonResponse({ code: 403, message: 'No permission' }, 403))
    await expect(
      downloadFile('/api/Admin/File/Download', { r: 'x.txt' }, context(denied.impl)),
    ).rejects.toThrow('No permission')
  })

  it('复制链路遇到 200 HTML 时整体失败，不会显示成功', async () => {
    const { impl } = fakeFetch((url) => (url.includes('/Copy') ? htmlResponse() : jsonResponse({ code: 0 })))
    const transport: FileClipboardTransport = {
      clear: async (r) => {
        await postFileAction('/api/Admin/File/ClearClipboard', { r }, context(impl))
      },
      copy: async (r, f) => {
        await postFileAction('/api/Admin/File/Copy', { r, f }, context(impl))
      },
      paste: async () => undefined,
      move: async () => undefined,
      cancel: async () => undefined,
    }
    await expect(copyFileEntry(transport, 'docs', 'a.txt')).rejects.toThrow()
  })
})
