import { describe, expect, it } from 'vitest';
import { validateEntryName } from '#lib/utils/fileEntry.ts';

describe('文件名称校验', () => {
  it('拒绝空名与路径字符', () => {
    expect(validateEntryName(' ')).toBe('empty');
    expect(validateEntryName('a/b')).toBe('invalid');
    expect(validateEntryName('..')).toBe('invalid');
    expect(validateEntryName('正常')).toBe('');
  });
});
