import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { buildSubmitData, formatFieldErrors, isBlank, normalizeFieldValue, validateFields } from '#lib/utils/form.ts';

const fields = [
  { name: 'Id', typeName: 'Int32', primaryKey: true },
  { name: 'Name', typeName: 'String', displayName: '名称', required: true },
  { name: 'Sex', typeName: 'Int32', displayName: '性别', dataSource: { '1': '男' }, required: true },
  { name: 'Mail', typeName: 'String', itemType: 'mail', displayName: '邮箱' },
  { name: 'Age', typeName: 'Int32', displayName: '年龄', required: true },
] as DataField[];

describe('表单校验与提交', () => {
  it('必填校验按字段标签给出提示', () => {
    const errors = validateFields(fields, { name: '  ' });
    expect(errors.map((item) => item.message)).toEqual(['名称不能为空', '性别不能为空', '年龄不能为空']);
  });

  it('邮箱格式、数值合法性校验', () => {
    const errors = validateFields(fields, { name: '张三', sex: 1, mail: 'bad-mail', age: 'abc' });
    expect(errors.map((item) => item.field)).toEqual(['Mail', 'Age']);
  });

  it('空值判定覆盖空串与空数组', () => {
    expect(isBlank('')).toBe(true);
    expect(isBlank('  ')).toBe(true);
    expect(isBlank([])).toBe(true);
    expect(isBlank(0)).toBe(false);
    expect(isBlank(false)).toBe(false);
  });

  it('数值枚举按数字提交，多选转逗号串', () => {
    expect(normalizeFieldValue(fields[2], '1')).toBe(1);
    expect(normalizeFieldValue({ name: 'Tags', itemType: 'checkbox' } as DataField, ['a', 'b'])).toBe('a,b');
  });

  it('提交只包含表单字段，编辑时补齐主键', () => {
    const data = buildSubmitData(fields, { Name: '张三', Sex: 1, Age: 18, Extra: 'x' }, 'Id', false);
    expect(data).toEqual({ Name: '张三', Sex: 1, Age: 18 });

    const edit = buildSubmitData(fields, { Name: '张三', Sex: 1, Age: 18, Id: 9 }, 'Id', true);
    expect(edit.Id).toBe(9);
  });

  it('错误列表合并为一行', () => {
    expect(formatFieldErrors([{ field: 'a', message: 'A' }, { field: 'b', message: 'B' }])).toBe('A；B');
  });
});
