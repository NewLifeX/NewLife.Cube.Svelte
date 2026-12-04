/**
 * 统计行计算。
 *
 * 后端 `/meta` 未下发 stat 时，按当前页数据对数值字段求和，首列由页面标注“本页合计”，避免把分页数据误报为全量。
 */
import type { DataField } from '@newlifex/cube';
import { resolveWidget } from '@newlifex/cube';
import { rawFieldValue } from '#lib/utils/format.ts';

/**
 * 计算数值字段合计。
 *
 * @param fields 列表字段
 * @param rows 当前页数据
 * @returns 字段名 → 合计；无数值字段时返回 null
 */
export function computeClientStat(
  fields: DataField[],
  rows: Record<string, unknown>[],
): Record<string, unknown> | null {
  if (!rows?.length) return null;
  const totals: Record<string, unknown> = {};
  let any = false;
  for (const field of fields ?? []) {
    if (field.primaryKey) continue;
    const widget = resolveWidget(field).widget;
    if (widget !== 'number' && widget !== 'mapInput') continue;
    let sum = 0;
    let hit = false;
    for (const row of rows) {
      const value = Number(rawFieldValue(row, field));
      if (Number.isFinite(value)) {
        sum += value;
        hit = true;
      }
    }
    if (hit) {
      totals[field.name] = sum;
      any = true;
    }
  }
  return any ? totals : null;
}
