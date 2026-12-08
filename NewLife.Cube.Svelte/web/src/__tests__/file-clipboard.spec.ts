// 文件管理剪贴板编排单测：真实调用 Copy/Paste/Move/CancelCopy/ClearClipboard，并保持单项选择语义
import { describe, expect, it, vi } from 'vitest'
import {
  cancelFileEntry,
  clearFileClipboard,
  copyFileEntry,
  pasteFileEntry,
  type FileClipboardTransport,
} from '#lib/utils/fileClipboard.ts'

function fakeTransport() {
  const calls: string[] = []
  const transport: FileClipboardTransport = {
    copy: async (r, f) => {
      calls.push(`copy ${r} ${f}`)
    },
    paste: async (r) => {
      calls.push(`paste ${r}`)
    },
    move: async (r) => {
      calls.push(`move ${r}`)
    },
    cancel: async (r, f) => {
      calls.push(`cancel ${r} ${f}`)
    },
    clear: async (r) => {
      calls.push(`clear ${r}`)
    },
  }
  return { transport, calls }
}

describe('文件管理剪贴板', () => {
  it('复制前先清空服务端剪贴板，再调用 Copy，避免旧条目叠加', async () => {
    const { transport, calls } = fakeTransport()
    await expect(copyFileEntry(transport, 'docs', 'a.txt')).resolves.toBe('a.txt')
    expect(calls).toEqual(['clear docs', 'copy docs a.txt'])
  })

  it('粘贴与移动调用对应端点，成功后本地剪贴板清空', async () => {
    const paste = fakeTransport()
    await expect(pasteFileEntry(paste.transport, 'target', false)).resolves.toBe('')
    expect(paste.calls).toEqual(['paste target'])

    const move = fakeTransport()
    await expect(pasteFileEntry(move.transport, 'target', true)).resolves.toBe('')
    expect(move.calls).toEqual(['move target'])
  })

  it('取消复制与清空剪贴板调用对应端点', async () => {
    const cancel = fakeTransport()
    await expect(cancelFileEntry(cancel.transport, 'docs', 'a.txt')).resolves.toBe('')
    expect(cancel.calls).toEqual(['cancel docs a.txt'])

    const clear = fakeTransport()
    await expect(clearFileClipboard(clear.transport, 'docs')).resolves.toBe('')
    expect(clear.calls).toEqual(['clear docs'])
  })

  it('Copy 失败时向上抛出，且调用方能看到清空已先执行', async () => {
    const calls: string[] = []
    const transport: FileClipboardTransport = {
      copy: vi.fn(async () => {
        calls.push('copy')
        throw new Error('File or directory not found.')
      }),
      paste: vi.fn(),
      move: vi.fn(),
      cancel: vi.fn(),
      clear: vi.fn(async () => {
        calls.push('clear')
      }),
    }
    await expect(copyFileEntry(transport, 'docs', 'missing.txt')).rejects.toThrow('File or directory not found.')
    expect(calls).toEqual(['clear', 'copy'])
  })
})
