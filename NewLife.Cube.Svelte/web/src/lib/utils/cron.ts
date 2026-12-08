/**
 * Cron 表达式解析与归一（SPA-34r）。
 *
 * 后端把 Cron 字段标记为 `itemType=cron`，提交前要求星期用数字。
 * 本模块只做纯文本处理，供编辑器组件与单元测试共用：
 * - 六段（秒 分 时 日 月 周）拆分与补齐；
 * - 星期英文缩写（MON 等）归一为数字，也接受范围与枚举写法（MON-FRI、MON,WED）；
 * - 段数不足 / 范围越界的提示；
 * - 把当前表达式翻译成人话预览。
 */
import { tx } from './i18n.ts';

/** 六段名称，顺序与表达式一致 */
export const CRON_SEGMENTS = ['second', 'minute', 'hour', 'day', 'month', 'week'] as const;

/** 段名 */
export type CronSegment = (typeof CRON_SEGMENTS)[number];

/** 每段的取值范围提示 */
export const CRON_RANGES: Record<CronSegment, string> = {
  second: '0-59',
  minute: '0-59',
  hour: '0-23',
  day: '1-31',
  month: '1-12',
  week: '0-6',
};

/** 每段的取值范围（用于校验） */
const BOUNDS: Record<CronSegment, [number, number]> = {
  second: [0, 59],
  minute: [0, 59],
  hour: [0, 23],
  day: [1, 31],
  month: [1, 12],
  week: [0, 6],
};

/** 常用模板（文案走词表） */
export const CRON_PRESETS: Array<{ label: string; expression: string }> = [
  { label: '每分钟', expression: '* * * * * *' },
  { label: '每 5 分钟', expression: '0 */5 * * * *' },
  { label: '每小时', expression: '0 0 * * * *' },
  { label: '每天 9 点', expression: '0 0 9 * * *' },
  { label: '工作日 9 点', expression: '0 0 9 ? * 1-5' },
  { label: '每周一 9 点', expression: '0 0 9 ? * 1' },
  { label: '每月 1 号零点', expression: '0 0 0 1 * *' },
];

/** 星期缩写 → 数字 */
const WEEK_MAP: Record<string, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

/** 数字星期 → 词条键 */
const WEEK_LABEL_KEYS: Record<number, string> = {
  0: '周日',
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
};

/** 月份词条键 */
const MONTH_LABEL_KEYS: Record<number, string> = {
  1: '1 月',
  2: '2 月',
  3: '3 月',
  4: '4 月',
  5: '5 月',
  6: '6 月',
  7: '7 月',
  8: '8 月',
  9: '9 月',
  10: '10 月',
  11: '11 月',
  12: '12 月',
};

/** 拆分表达式；空串返回空数组 */
export function splitCron(expression: string | null | undefined): string[] {
  return String(expression ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * 表达式是否完整（六段）。
 *
 * @param expression Cron 表达式
 * @returns 段数是否为 6
 */
export function isCompleteCron(expression: string | null | undefined): boolean {
  return splitCron(expression).length === 6;
}

/**
 * 按段取值，缺失段补 `*`。
 *
 * @param expression Cron 表达式
 * @returns 恰好 6 段的数组
 */
export function cronSegments(expression: string | null | undefined): string[] {
  const parts = splitCron(expression);
  return CRON_SEGMENTS.map((_, index) => parts[index] ?? '*');
}

/** 单个 token 归一：英文星期缩写（三字母词边界）替换为数字，其余原样。
 *
 * 与后端 `CronJobController.CronExpression.Normalize` 的 `\b[A-Za-z]{3}\b` 口径一致：
 * 已是数字的 token（如 `1-5`）不会被吞掉相邻字符，因此归一结果二次归一不变。
 */
function normalizeWeekToken(token: string): string {
  return token.replace(/\b[A-Za-z]{3}\b/g, (word) => {
    const value = WEEK_MAP[word.toUpperCase()];
    return value === undefined ? word : String(value);
  });
}

/**
 * 归一 Cron 表达式：星期段的英文缩写转数字，段间统一单空格。
 *
 * @param expression 原始表达式（可能含 MON 等缩写）
 * @returns 归一后的表达式
 */
export function normalizeCron(expression: string | null | undefined): string {
  return splitCron(expression)
    .map((part, index) => (index === 5 ? normalizeWeekToken(part) : part))
    .join(' ');
}

/**
 * 合并分段输入为表达式。
 *
 * @param segments 分段值（不足补 `*`，空值视为 `*`）
 * @returns 归一后的六段表达式
 */
export function joinCronSegments(segments: string[]): string {
  return normalizeCron(CRON_SEGMENTS.map((_, index) => (segments[index] ?? '').trim() || '*').join(' '));
}

/** 解析单段的数值序列，用于范围校验 */
function numbersOf(segment: CronSegment, token: string): number[] | null {
  const text = token.trim();
  if (!text || text === '*' || text === '?') return null;
  // 步进：*/n 或 a-b/n、a/n
  const [base, stepText] = text.split('/');
  const step = stepText === undefined ? 1 : Number(stepText);
  if (!Number.isFinite(step) || step <= 0) return [NaN];
  if (base === '*') return null;
  // 列表与范围
  const out: number[] = [];
  for (const piece of base.split(',')) {
    const [from, to] = piece.split('-');
    const start = Number(from);
    const end = to === undefined ? start : Number(to);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return [NaN];
    if (to === undefined) {
      out.push(start);
      continue;
    }
    const min = Math.min(start, end);
    const max = Math.max(start, end);
    for (let value = min; value <= max; value += step) out.push(value);
  }
  return out;
}

/**
 * 校验表达式：段数与各段数值范围。
 *
 * @param expression Cron 表达式
 * @returns 错误提示（已翻译）；通过时返回空串
 */
export function validateCron(expression: string | null | undefined): string {
  const parts = splitCron(expression);
  if (parts.length === 0) return tx('Cron 表达式不能为空');
  if (parts.length < 6) return tx('Cron 段数不足，需要 6 段：秒 分 时 日 月 周');
  if (parts.length > 6) return tx('Cron 段数过多，只需要 6 段：秒 分 时 日 月 周');

  for (let index = 0; index < 6; index++) {
    const segment = CRON_SEGMENTS[index];
    const values = numbersOf(segment, parts[index]);
    if (!values) continue;
    const [lower, upper] = BOUNDS[segment];
    for (const value of values) {
      if (!Number.isFinite(value) || value < lower || value > upper) {
        return tx('Cron {0}段取值超出范围 {1}', tx(segmentNameKey(segment)), CRON_RANGES[segment]);
      }
    }
  }
  return '';
}

/** 段名中文（词条键） */
function segmentNameKey(segment: CronSegment): string {
  switch (segment) {
    case 'second':
      return '秒';
    case 'minute':
      return '分';
    case 'hour':
      return '时';
    case 'day':
      return '日';
    case 'month':
      return '月';
    default:
      return '周';
  }
}

/** 星期值显示：数字转「周一」等；无法识别原样返回 */
function weekName(value: string): string {
  const num = Number(value);
  const key = Number.isFinite(num) ? WEEK_LABEL_KEYS[num] : undefined;
  return key ? tx(key) : value;
}

/** 月份值显示：数字转「1 月」；无法识别原样返回 */
function monthName(value: string): string {
  const num = Number(value);
  const key = Number.isFinite(num) ? MONTH_LABEL_KEYS[num] : undefined;
  return key ? tx(key) : value;
}

/** 单段人话：覆盖通配、间任意、步进、区间、枚举与具体值 */
function describeSegment(segment: CronSegment, raw: string): string {
  const value = raw.trim();
  const unit = tx(segmentNameKey(segment));
  if (value === '*') return tx('每{0}', unit);
  if (value === '?') return tx('不限{0}', unit);

  const step = /^\*\/(\d+)$/.exec(value);
  if (step) return tx('每 {0} {1}', step[1], unit);

  const range = /^(\S+)-(\S+)$/.exec(value);
  if (range) {
    const from = segment === 'week' ? weekName(range[1]) : segment === 'month' ? monthName(range[1]) : range[1];
    const to = segment === 'week' ? weekName(range[2]) : segment === 'month' ? monthName(range[2]) : range[2];
    return tx('{0} {1} 到 {2}', unit, from, to);
  }

  const list = value.split(',');
  if (list.length > 1) {
    const names = list.map((item) =>
      segment === 'week' ? weekName(item) : segment === 'month' ? monthName(item) : item,
    );
    return tx('{0} {1}', unit, names.join(tx('、')));
  }

  if (segment === 'week') return weekName(value);
  if (segment === 'month') return monthName(value);
  if (segment === 'day') return tx('{0} {1} 日', unit, value);
  if (segment === 'hour') return tx('{0} {1} 时', unit, value);
  if (segment === 'minute') return tx('{0} {1} 分', unit, value);
  return tx('{0} {1} 秒', unit, value);
}

/**
 * 生成人话预览。
 *
 * @param expression Cron 表达式
 * @returns 六段描述拼接；表达式不完整时返回空串
 */
export function describeCron(expression: string | null | undefined): string {
  if (!isCompleteCron(expression)) return '';
  const segments = cronSegments(expression);
  return CRON_SEGMENTS.map((segment, index) => describeSegment(segment, segments[index]))
    .filter(Boolean)
    .join(tx('，'));
}
