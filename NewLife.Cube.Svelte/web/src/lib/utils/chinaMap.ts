/**
 * 离线中国地图（SPA-30r）。
 *
 * 列表图表入口探测到 `series.type=map` 时，用随包发布的 GeoJSON 注册 ECharts 地图，
 * 不引用任何在线地图服务（不加载天地图/百度/高德等瓦片或服务端 JSON）。
 *
 * 名称归一：地区库给的是「北京市」「内蒙古自治区」全称，GeoJSON 用「北京」「内蒙古」简称；
 * 数据侧统一过一遍 {@link toProvinceShortName}，地图才能着色。
 */

/** ECharts 地图注册名，与 `series.map`（缺省）及散点 `coordinateSystem=geo` 共用 */
export const CHINA_MAP_NAME = 'china';

/** 省份简称 → 全称（地区库口径） */
const PROVINCE_FULL: Record<string, string> = {
  北京: '北京市',
  天津: '天津市',
  上海: '上海市',
  重庆: '重庆市',
  河北: '河北省',
  山西: '山西省',
  辽宁: '辽宁省',
  吉林: '吉林省',
  黑龙江: '黑龙江省',
  江苏: '江苏省',
  浙江: '浙江省',
  安徽: '安徽省',
  福建: '福建省',
  江西: '江西省',
  山东: '山东省',
  河南: '河南省',
  湖北: '湖北省',
  湖南: '湖南省',
  广东: '广东省',
  海南: '海南省',
  四川: '四川省',
  贵州: '贵州省',
  云南: '云南省',
  陕西: '陕西省',
  甘肃: '甘肃省',
  青海: '青海省',
  台湾: '台湾省',
  内蒙古: '内蒙古自治区',
  广西: '广西壮族自治区',
  西藏: '西藏自治区',
  宁夏: '宁夏回族自治区',
  新疆: '新疆维吾尔自治区',
  香港: '香港特别行政区',
  澳门: '澳门特别行政区',
};

const ADMIN_SUFFIX = /(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/u;

/**
 * 行政区划名归一为地图简称。
 *
 * @param name 地区名（全称或简称）
 * @returns 简称；无法识别时原样返回
 */
export function toProvinceShortName(name: string | null | undefined): string {
  const text = String(name ?? '').trim();
  if (!text) return '';
  const short = text.replace(ADMIN_SUFFIX, '');
  return short || text;
}

/**
 * 行政区划名归一为地图可识别的省名（向后兼容全称写法）。
 *
 * @param name 地区名
 * @returns 全称；无法识别时原样返回
 */
export function normalizeProvinceName(name: string | null | undefined): string {
  const text = String(name ?? '').trim();
  if (!text) return '';
  if (Object.values(PROVINCE_FULL).includes(text)) return text;
  return PROVINCE_FULL[toProvinceShortName(text)] ?? text;
}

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
  return series.some((item) => (item as Record<string, unknown> | null)?.type === 'map');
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
 * 归一地图系列数据里的行政区划名，并补注册名。
 *
 * @param option 图表项
 * @returns 新的图表项；非地图图表原样返回
 */
export function normalizeMapOption(option: ChartOption): ChartOption {
  const series = option?.series;
  if (!Array.isArray(series)) return option;
  const next = series.map((item) => {
    const one = item as Record<string, unknown> | null;
    if (one?.type !== 'map') return item;
    const data = Array.isArray(one.data) ? one.data : [];
    return {
      ...one,
      map: (one.map as string) || CHINA_MAP_NAME,
      data: data.map((raw) => {
        const row = raw as Record<string, unknown>;
        return typeof row?.name === 'string' ? { ...row, name: toProvinceShortName(row.name) } : raw;
      }),
    };
  });
  return { ...option, series: next };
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
