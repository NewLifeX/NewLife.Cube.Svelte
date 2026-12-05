import { describe, expect, it } from 'vitest';
import { extractUserSearchRows, normalizeUserId, toUserSearchOption } from '#lib/utils/userSearch.ts';

describe('用户模糊搜索', () => {
  it('用户编号归一：只接受正整数', () => {
    expect(normalizeUserId('12')).toBe(12);
    expect(normalizeUserId(12.9)).toBe(12);
    expect(normalizeUserId(0)).toBeUndefined();
    expect(normalizeUserId('abc')).toBeUndefined();
    expect(normalizeUserId(undefined)).toBeUndefined();
  });

  it('选项优先昵称并附带代码，缺少名称时回退编号', () => {
    expect(toUserSearchOption({ id: 1, name: 'alice', displayName: '爱丽丝', code: 'alice' })).toEqual({
      value: 1,
      name: '爱丽丝',
      code: 'alice',
      label: '爱丽丝（alice）',
    });
    expect(toUserSearchOption({ Id: 2, Name: 'bob' })).toEqual({
      value: 2,
      name: 'bob',
      code: '',
      label: 'bob',
    });
    expect(toUserSearchOption({ id: 3 })).toEqual({
      value: 3,
      name: '',
      code: '',
      label: '#3',
    });
    expect(toUserSearchOption({ id: 0 })).toBeNull();
  });

  it('兼容响应信封与裸数组', () => {
    expect(extractUserSearchRows({ data: [{ id: 1 }] })).toEqual([{ id: 1 }]);
    expect(extractUserSearchRows([{ id: 2 }])).toEqual([{ id: 2 }]);
    expect(extractUserSearchRows({ data: null })).toEqual([]);
    expect(extractUserSearchRows(undefined)).toEqual([]);
  });
});
