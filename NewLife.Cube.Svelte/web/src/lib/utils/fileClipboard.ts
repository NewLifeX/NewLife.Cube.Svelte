/**
 * 文件管理复制/粘贴/移动编排。
 *
 * 后端把剪贴板放在服务端 Session（FileController.Copy/Paste/Move），前端只保存当前选中项用于按钮状态。
 * 所有端点都由页面注入，便于单测校验调用顺序与失败行为。
 */

/** 后端文件剪贴板操作；由页面注入 HTTP 调用，便于单测校验调用顺序 */
export interface FileClipboardTransport {
  /** 加入服务端剪贴板（POST /api/Admin/File/Copy） */
  copy(r: string, f: string): Promise<void>
  /** 粘贴到当前目录（POST /api/Admin/File/Paste） */
  paste(r: string): Promise<void>
  /** 移动到当前目录（POST /api/Admin/File/Move） */
  move(r: string): Promise<void>
  /** 从服务端剪贴板移除指定项（POST /api/Admin/File/CancelCopy） */
  cancel(r: string, f: string): Promise<void>
  /** 清空服务端剪贴板（POST /api/Admin/File/ClearClipboard） */
  clear(r: string): Promise<void>
}

/**
 * 复制文件或目录到服务端剪贴板。
 *
 * 服务端剪贴板是列表且不随目录列表返回，页面重载后本地状态为空但服务端可能有残留；
 * 因此每次复制前先清空，保证页面维护的单项剪贴板与服务端一致。
 * 只有全部请求成功才返回新的剪贴板值，失败由调用方提示并重置本地状态。
 *
 * @param transport 后端操作
 * @param r 当前目录相对路径
 * @param f 待复制项的相对路径
 * @returns 新的剪贴板值（即 f）
 */
export async function copyFileEntry(transport: FileClipboardTransport, r: string, f: string): Promise<string> {
  await transport.clear(r)
  await transport.copy(r, f)
  return f
}

/**
 * 把服务端剪贴板内容粘贴或移动到当前目录。
 *
 * @param transport 后端操作
 * @param r 目标目录相对路径
 * @param move true 移动，false 复制
 * @returns 操作后的本地剪贴板值（后端已清空剪贴板）
 */
export async function pasteFileEntry(transport: FileClipboardTransport, r: string, move: boolean): Promise<string> {
  if (move) await transport.move(r)
  else await transport.paste(r)
  return ''
}

/**
 * 从服务端剪贴板移除当前项。
 *
 * @param transport 后端操作
 * @param r 当前目录相对路径
 * @param f 待移除项的相对路径
 * @returns 操作后的本地剪贴板值
 */
export async function cancelFileEntry(transport: FileClipboardTransport, r: string, f: string): Promise<string> {
  await transport.cancel(r, f)
  return ''
}

/**
 * 清空服务端剪贴板。
 *
 * @param transport 后端操作
 * @param r 当前目录相对路径
 * @returns 操作后的本地剪贴板值
 */
export async function clearFileClipboard(transport: FileClipboardTransport, r: string): Promise<string> {
  await transport.clear(r)
  return ''
}
