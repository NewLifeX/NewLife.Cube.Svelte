/**
 * 文件/文件夹名称校验（H-05）
 *
 * 新建文件夹与重命名共用：名称非空且不含 `/`、`\`、`..`（服务端仍会再校验一次）。
 */

/**
 * 校验文件/文件夹名称
 *
 * @param name 名称
 * @returns 失败原因；通过返回空串
 */
export function validateEntryName(name: string): 'empty' | 'invalid' | '' {
  const text = (name ?? '').trim()
  if (!text) return 'empty'
  if (text.includes('/') || text.includes('\\') || text.includes('..')) return 'invalid'
  return ''
}
