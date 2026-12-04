import { describe, expect, it } from 'vitest';
import { sanitizeFilename, sanitizeHtml } from '#lib/utils/sanitize.ts';
import { checkImport, checkUpload, detectImportFormat, filenameFromDisposition } from '#lib/utils/upload.ts';
import { fallbackExportName } from '#lib/utils/download.ts';

/** 构造最小 File 对象，便于在 node 环境测试大小与扩展名 */
function makeFile(name: string, size = 10): File {
  return { name, size } as File;
}

describe('HTML 消毒', () => {
  it('无 DOM 时移除脚本、事件属性与危险协议', () => {
    const html = '<div onclick="steal()">hi<script>alert(1)</script><a href="javascript:alert(1)">x</a></div>';
    const safe = sanitizeHtml(html);
    expect(safe).not.toContain('script');
    expect(safe).not.toContain('onclick');
    expect(safe).not.toContain('javascript:');
  });

  it('空值与纯文本保持', () => {
    expect(sanitizeHtml(null)).toBe('');
    expect(sanitizeHtml('plain text')).toBe('plain text');
  });

  it('文件名去掉路径与控制字符', () => {
    expect(sanitizeFilename('../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('a<b>c.txt')).toBe('a_b_c.txt');
    expect(sanitizeFilename('')).toBe('file');
  });
});

describe('上传与导入限制', () => {
  it('图片只允许白名单扩展名且限制 5MB', () => {
    expect(checkUpload(makeFile('a.png'), 'image').ok).toBe(true);
    expect(checkUpload(makeFile('a.svg'), 'image').ok).toBe(false);
    expect(checkUpload(makeFile('a.png', 6 * 1024 * 1024), 'image').ok).toBe(false);
  });

  it('附件拒绝可执行脚本与超限', () => {
    expect(checkUpload(makeFile('run.exe'), 'attachment').ok).toBe(false);
    expect(checkUpload(makeFile('a.pdf'), 'attachment').ok).toBe(true);
  });

  it('导入自动识别 Excel/Csv/Json/Zip，拒绝 XML', () => {
    expect(detectImportFormat('a.xlsx')).toBe('Excel');
    expect(detectImportFormat('a.csv')).toBe('Csv');
    expect(detectImportFormat('a.json')).toBe('Json');
    expect(detectImportFormat('a.zip')).toBe('Zip');
    expect(detectImportFormat('a.xml')).toBeNull();
    expect(checkImport(makeFile('a.zip')).format).toBe('Zip');
    expect(checkImport(makeFile('a.xml')).ok).toBe(false);
  });

  it('解析 Content-Disposition 与导出兜底文件名', () => {
    expect(filenameFromDisposition('attachment; filename="x.csv"')).toBe('x.csv');
    expect(filenameFromDisposition("attachment; filename*=UTF-8''%E4%B8%AD%E6%96%87.xlsx")).toBe('中文.xlsx');
    expect(fallbackExportName('/School/Student', 'Excel')).toMatch(/^Student-\d{8}\.xlsx$/);
    expect(fallbackExportName('/Admin/User', 'Zip')).toMatch(/\.zip$/);
  });
});
