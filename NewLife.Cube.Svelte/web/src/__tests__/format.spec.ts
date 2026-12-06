import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { formatDateTime, formatFieldValue, formatJsonText, isColorField, isFileField, isImageField, rawFieldValue, resolveFieldLink, splitMultiValue } from '#lib/utils/format.ts';

describe('展示格式化', () => {
  it('日期时间只截断已有格式，不做时区换算', () => {
    expect(formatDateTime('2026-12-03T08:09:10')).toBe('2026-12-03 08:09:10');
    expect(formatDateTime('2026-12-03T08:09:10', false)).toBe('2026-12-03');
    expect(formatDateTime('bad')).toBe('bad');
  });

  it('布尔、字典、数字与多值展示', () => {
    expect(formatFieldValue({ name: 'Enable', typeName: 'Boolean' } as DataField, true)).toBe('是');
    expect(formatFieldValue({ name: 'Enable', typeName: 'Boolean' } as DataField, false)).toBe('否');
    expect(formatFieldValue({ name: 'Sex', dataSource: { '1': '男' } } as DataField, 1)).toBe('男');
    expect(formatFieldValue({ name: 'Amount', typeName: 'Decimal', scale: 3 } as DataField, 100.5)).toBe('100.500');
    expect(splitMultiValue('["a","b"]')).toEqual(['a', 'b']);
    expect(splitMultiValue('a,b')).toEqual(['a', 'b']);
    expect(formatJsonText('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(formatJsonText('{bad')).toBe('{bad');
  });

  it('名称列优先取 valueField', () => {
    const field = { name: 'Name', valueField: 'NickName' } as DataField;
    expect(rawFieldValue({ name: '张三', nickName: '小三' }, field)).toBe('小三');
    expect(rawFieldValue({ name: '张三' }, field)).toBe('张三');
  });

  it('链接模板替换字段并识别目标', () => {
    const field = { name: 'Name', url: '/Detail/{Id}', text: '查看{Name}', target: '_blank' } as DataField;
    const link = resolveFieldLink(field, { id: 42, name: '张三' });
    expect(link).toEqual({ href: '/Detail/42', text: '查看张三', target: '_blank' });
  });

  it('按 ItemType 判定图片/文件/颜色', () => {
    expect(isImageField({ itemType: 'image' } as DataField)).toBe(true);
    expect(isFileField({ itemType: 'file' } as DataField)).toBe(true);
    expect(isColorField({ itemType: 'color' } as DataField)).toBe(true);
  });

  it('百分比/金额/GMK 按 ItemType 格式化', () => {
    expect(formatFieldValue({ name: 'Rate', itemType: 'percent', typeName: 'Double', scale: 1 } as DataField, 0.856)).toBe('85.6%');
    expect(formatFieldValue({ name: 'Amount', itemType: 'money', typeName: 'Decimal' } as DataField, 1234.5)).toBe('¥1,234.50');
    expect(formatFieldValue({ name: 'Size', itemType: 'GMK', typeName: 'Int64' } as DataField, 2048)).toBe('2K');
  });
});
