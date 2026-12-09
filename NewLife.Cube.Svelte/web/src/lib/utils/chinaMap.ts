/**
 * 离线中国地图（SPA-30r）。
 *
 * 省份名归一与地图 option 组装已上收到 `@newlifex/cube`，各皮肤同一份口径；
 * 本文件只保留 Svelte 宿主相关部分：GeoJSON 随包加载、visualMap 组装与占位文案。
 * 不引用任何在线地图服务（不加载天地图/百度/高德等瓦片或服务端 JSON）。
 */
export {
  CHINA_MAP_NAME,
  PROVINCE_FULL_NAMES,
  toProvinceShortName,
  normalizeProvinceName,
  isMapSeries,
  normalizeMapOption,
  isMapChartEmpty,
} from '@newlifex/cube';
import { isMapSeries } from '@newlifex/cube';

/** 图表项（后端 `charts` 下发 ECharts option 本身） */
export type ChartOption = Record<string, unknown>;

/**
 * 是否含地图系列。
 *
 * @param option 图表项
 * @returns 任一 `series.type=map` 时为 true
 */
export function hasMapSeries(option: ChartOption | null | undefined): boolean {
  const series = option?.series;
  if (!Array.isArray(series)) return false;
  return series.some((item) => isMapSeries(item));
}

/**
 * 是否含散点系列（城市按经纬度打点）。
 *
 * @param option 图表项
 * @returns 任一 `series.type=scatter|effectScatter` 时为 true
 */
export function hasScatterSeries(option: ChartOption | null | undefined): boolean {
  const series = option?.series;
  if (!Array.isArray(series)) return false;
  return series.some((item) => ['scatter', 'effectscatter'].includes(String((item as Record<string, unknown> | null)?.type ?? '').toLowerCase()));
}

/**
 * 按数量给出 visualMap 配置（省份着色）。
 *
 * 后端已声明 visualMap 时保留原配置，仅补上 `seriesIndex` 指向地图系列。
 *
 * @param data 地图数据
 * @param seriesIndex 地图系列下标
 * @returns visualMap 配置项
 */
export function buildMapVisualMap(data: unknown[], seriesIndex = 0): Record<string, unknown> {
  const values = data
    .map((item) => Number((item as Record<string, unknown>)?.value))
    .filter((value) => Number.isFinite(value));
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 1;
  return {
    type: 'continuous',
    min: Math.min(min, max),
    max: Math.max(min, max) === Math.min(min, max) ? Math.min(min, max) + 1 : Math.max(min, max),
    left: 16,
    bottom: 16,
    text: ['高', '低'],
    calculable: true,
    inRange: { color: ['#e0f2fe', '#2563eb'] },
    seriesIndex,
  };
}

/**
 * 加载离线中国地图 GeoJSON（随包发布的 antvis/china-geojson 数据）。
 *
 * @returns 全国 GeoJSON；数据缺失时返回 null
 */
export async function loadChinaGeoJson(): Promise<unknown | null> {
  try {
    const mod = (await import('../assets/geo/china.json')) as { default?: unknown };
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

/** 地图不可用时的占位提示 */
export const MAP_UNAVAILABLE_KEY = '地图数据加载失败，暂无法显示地区分布';

/** 尚未注册地图时的占位提示 */
export const MAP_LOADING_KEY = '正在加载地图…';

/** 地图系列缺少 visualMap 时的后备着色配置（按数据范围自动取最值） */
export function applyDefaultMapVisualMap(option: ChartOption): ChartOption {
  const series = Array.isArray(option?.series) ? (option.series as Record<string, unknown>[]) : [];
  const mapIndex = series.findIndex((item) => item?.type === 'map');
  if (mapIndex < 0) return option;
  const existing = option.visualMap ?? option.visualMapContinuous;
  if (existing) {
    const list = Array.isArray(existing) ? existing : [existing];
    const patched = list.map((item) => ({ ...(item as Record<string, unknown>), seriesIndex: mapIndex }));
    return { ...option, visualMap: patched };
  }
  return { ...option, visualMap: buildMapVisualMap(series[mapIndex]?.data as unknown[] ?? [], mapIndex) };
}
