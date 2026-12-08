/**
 * 文件管理请求构造。
 *
 * API 控制器不会从表单体绑定 String 参数，路径等简单参数统一拼查询串；
 * 文件上传只把文件本体放入 multipart/form-data，避免浏览器手工设置边界。
 */

/**
 * 把简单参数拼到动作接口 URL 的查询串。
 *
 * @param url 动作接口地址
 * @param params 简单参数
 * @returns 带查询串的完整地址
 */
export function buildFileActionUrl(url: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString()
  return query ? `${url}?${query}` : url
}

/**
 * 构造文件上传请求体：只包含 file 字段。
 *
 * @param file 待上传文件
 * @returns multipart 请求体
 */
export function buildFileUploadBody(file: Blob): FormData {
  const body = new FormData()
  body.append('file', file)
  return body
}
