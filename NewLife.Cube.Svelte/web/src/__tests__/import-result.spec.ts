import { describe, expect, it } from 'vitest';
import { normalizeImportReport, toImportErrorCsv } from '#lib/utils/importResult.ts';

describe('导入结果归一', () => {
  it('解析后端逐行明细', () => {
    const report = normalizeImportReport({
      code: 0,
      message: 'Imported [x.xlsx], 12 rows.',
      data: { total: 12, success: 10, invalid: 1, failed: 1, errors: [{ row: 7, message: 'bad format', sheet: 'User' }] },
    });
    expect(report).toMatchObject({ total: 12, success: 10, invalid: 1, failed: 1, failedAll: false });
    expect(report.errors).toEqual([{ line: 7, message: 'bad format', sheet: 'User' }]);
  });

  it('兼容被拆包报告与旧版消息', () => {
    expect(normalizeImportReport({ total: 3, success: 2, failed: 1 }).success).toBe(2);
    expect(normalizeImportReport({ code: 0, message: 'Imported [a.zip], 8 rows.', data: null }).success).toBe(8);
  });

  it('批次级失败 row=0 标记整体失败', () => {
    const report = normalizeImportReport({ code: -2, message: 'fail', data: { total: 5, failed: 1, errors: [{ row: 0, message: 'db offline' }] } });
    expect(report.failedAll).toBe(true);
    expect(report.errors[0].line).toBe(0);
  });
});

describe('失败行 CSV', () => {
  it('列头与转义', () => {
    const csv = toImportErrorCsv([
      { line: 7, message: 'Input "x", expected number', sheet: 'User' },
      { line: 0, message: 'batch\nfailed' },
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('行号,来源,原因');
    expect(lines[1]).toBe('7,User,"Input ""x"", expected number"');
    expect(lines[2]).toBe(',,"batch\nfailed"');
  });
});
