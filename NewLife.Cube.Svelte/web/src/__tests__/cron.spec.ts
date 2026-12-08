import { describe, expect, it } from 'vitest';
import {
  CRON_PRESETS,
  cronSegments,
  describeCron,
  isCompleteCron,
  joinCronSegments,
  normalizeCron,
  validateCron,
} from '#lib/utils/cron.ts';
import { normalizeFieldValue, validateFields } from '#lib/utils/form.ts';import type { DataField } from '@newlifex/cube';

const cronField = (extra: Record<string, unknown> = {}) =>
  ({ name: 'Cron', displayName: 'Cron', typeName: 'String', itemType: 'cron', ...extra }) as DataField;

describe('Cron 表达式编辑器（SPA-34r）', () => {
  it('星期英文缩写归一为数字，其它段保持不变', () => {
    expect(normalizeCron('0 0 9 ? * MON')).toBe('0 0 9 ? * 1');
    expect(normalizeCron('0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
    expect(normalizeCron('0 0 9 ? * mon,sun')).toBe('0 0 9 ? * 1,0');
    expect(normalizeCron(' 0   0 9 * * * ')).toBe('0 0 9 * * *');
  });

  it('分段输入拼接为完整表达式，缺失段补 *', () => {
    expect(cronSegments('0 0 9')).toEqual(['0', '0', '9', '*', '*', '*']);
    expect(joinCronSegments(['0', '5', '', '1', '*', 'MON'])).toBe('0 5 * 1 * 1');
    expect(isCompleteCron('0 0 9 * * *')).toBe(true);
    expect(isCompleteCron('0 0 9')).toBe(false);
  });

  it('段数不足或取值越界给出提示，完整表达式通过', () => {
    expect(validateCron('0 0 9')).toContain('6');
    expect(validateCron('0 0 9 * * * *')).toContain('6');
    expect(validateCron('0 0 9 * 13 *')).not.toBe('');
    expect(validateCron('0 70 * * * *')).not.toBe('');
    expect(validateCron('0 0 9 * * *')).toBe('');
    expect(CRON_PRESETS.every((preset) => validateCron(preset.expression) === '')).toBe(true);
  });

  it('人话预览覆盖常用模板；不完整表达式不输出预览', () => {
    expect(describeCron('0 */5 * * * *')).not.toBe('');
    expect(describeCron('0 0 9 ? * 1')).toContain('9');
    expect(describeCron('0 0 9')).toBe('');
  });

  it('前端归一与后端一致：二次归一不变（数字字段不会被吞字符）', () => {
    // 后端 CronJobController.CronExpression.Normalize 用 \b[A-Za-z]{3}\b，本前端同口径
    const cases = [
      '0 0 9 ? * MON',
      '0 0 9 ? * MON-FRI',
      '0 0 9 ? * mon,sun',
      '0 0 9 ? * 1-5',
      '0 0 9 ? * 1,3,5',
      '0 0 9 ? * *',
      '0 0 9 ? * 0-6/2',
    ];
    for (const raw of cases) {
      const once = normalizeCron(raw);
      const twice = normalizeCron(once);
      expect(twice, `${raw} → ${once}`).toBe(once);
    }
    // 已归一的数字区间不能被吃掉相邻字符
    expect(normalizeCron('0 0 9 ? * 1-5')).toBe('0 0 9 ? * 1-5');
    expect(normalizeCron('0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
    expect(normalizeFieldValue(cronField(), normalizeCron('0 0 9 ? * MON'))).toBe('0 0 9 ? * 1');
  });

  it('归一以后（含星期缩写）的表达式通过校验', () => {
    expect(normalizeFieldValue(cronField(), '0 0 9 ? * MON')).toBe('0 0 9 ? * 1');
    expect(validateCron(normalizeCron('0 0 9 ? * MON'))).toBe('');
    const errors = validateFields([cronField()], { Cron: '0 0 9' });
    expect(errors).toHaveLength(1);
    expect(validateFields([cronField()], { Cron: normalizeCron('0 0 9 ? * MON') })).toEqual([]);
  });
});
