// 文件请求构造单测：简单参数必须在查询串，上传文件本体只走 multipart
import { describe, expect, it } from 'vitest'
import { buildFileActionUrl, buildFileUploadBody } from '#lib/utils/fileRequest.ts'

describe('文件管理请求构造', () => {
  it('路径等简单参数编码进查询串', () => {
    expect(buildFileActionUrl('/api/Admin/File/Delete', { r: 'docs/a b.txt' })).toBe(
      '/api/Admin/File/Delete?r=docs%2Fa+b.txt',
    )
    expect(buildFileActionUrl('/api/Admin/File/Rename', { r: 'docs/a&b=c', name: 'x' })).toBe(
      '/api/Admin/File/Rename?r=docs%2Fa%26b%3Dc&name=x',
    )
    expect(buildFileActionUrl('/api/Admin/File/Paste', { r: '' })).toBe('/api/Admin/File/Paste?r=')
    expect(buildFileActionUrl('/api/Admin/File/Delete', { r: 'src\\a.txt' })).toBe(
      '/api/Admin/File/Delete?r=src%5Ca.txt',
    )
  })

  it('无参数时不追加问号', () => {
    expect(buildFileActionUrl('/api/Admin/File/Download', {})).toBe('/api/Admin/File/Download')
  })

  it('上传请求体只含文件，文件名保留且路径不会重复放进表单体', async () => {
    const body = buildFileUploadBody(new File(['hello'], 'upload-me.txt', { type: 'text/plain' }))
    expect(body.get('r')).toBeNull()
    const file = body.get('file') as File
    expect(file).toBeTruthy()
    expect(file.name).toBe('upload-me.txt')
    expect(await file.text()).toBe('hello')
    expect(buildFileActionUrl('/api/Admin/File/Upload', { r: 'docs/a b' })).toContain('r=docs%2Fa+b')
  })
})
