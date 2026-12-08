/**
 * 列表图表视图（SPA-30r）。
 *
 * 列表页挂载时探测 `{prefix}/charts`，只有确有数据才显示图表入口；
 * `series.type=map` 时注册随包发布的离线中国地图（antvis/china-geojson，MIT），
 * 省份名做简称归一后按数量 visualMap 着色，城市散点按经纬度打点，不访问任何在线地图服务。
 *
 * 这里只放无 UI 依赖的纯逻辑：探测判定、地图注册、option 整形与实例生命周期。
 */
import type * as echarts from 'echarts';
import { CHINA_MAP_NAME, applyDefaultMapVisualMap, hasMapSeries, loadChinaGeoJson, normalizeMapOption } from './chinaMap.ts';

/** 图表项：后端 `charts` 返回 ECharts option 本身（`title` / `series` / …），也兼容 `{ option }` 包装 */
export type ChartItem = Record<string, unknown>;

/** 图表控制器依赖 */
export interface ChartRunnerDeps {
  /** ECharts 命名空间（页面通过 `import * as echarts from 'echarts'` 传入） */
  echarts: typeof echarts;
  /** 读取当前 DOM 容器 */
  element: (index: number) => HTMLElement | null | undefined;
}

/** 图表控制器 */
export interface ChartRunner {
  /** 是否已探测到图表数据；无数据时不显示图表入口 */
  readonly hasData: boolean;
  /** 图表中是否包含地图系列 */
  readonly needsMap: boolean;
  /** 离线地图是否注册完成 */
  readonly mapReady: boolean;
  /** 注入最新图表数据，返回是否包含地图系列 */
  setCharts(charts: ChartItem[]): boolean;
  /** 注册离线地图（幂等）；注册完成后可重新渲染 */
  ensureMap(): Promise<boolean>;
  /** 销毁旧实例后按容器顺序渲染 */
  render(): void;
  /** 销毁全部实例 */
  dispose(): void;
  /** 窗口尺寸变化时重排 */
  resize(): void;
}

/** 图表项是否为 ECharts option（去掉兼容包装） */
export function unwrapChartOption(item: ChartItem | null | undefined): ChartItem {
  return ((item as { option?: unknown } | null)?.option ?? item ?? {}) as ChartItem;
}

/**
 * 图表数据中是否含地图系列。
 *
 * @param charts 图表项
 * @returns 需要注册离线地图时为 true
 */
export function chartsNeedMap(charts: ChartItem[] | null | undefined): boolean {
  return (charts ?? []).some((item) => hasMapSeries(unwrapChartOption(item)));
}

/**
 * 按图表类型整形 option：地图归一省名并补 visualMap，其余原样返回。
 *
 * @param item 图表项
 * @returns 可直接 setOption 的 option
 */
export function shapeChartOption(item: ChartItem | null | undefined): ChartItem {
  const raw = unwrapChartOption(item);
  return hasMapSeries(raw) || raw.visualMap ? applyDefaultMapVisualMap(normalizeMapOption(raw)) : raw;
}

/**
 * 创建图表控制器。
 *
 * @param deps ECharts 命名空间与容器读取函数
 * @returns 控制器；页面按需调用 setCharts / ensureMap / render
 */
export function createChartRunner(deps: ChartRunnerDeps): ChartRunner {
  let charts: ChartItem[] = [];
  let instances: Array<{ dispose: () => void; setOption: (option: unknown) => void; resize: () => void }> = [];
  let mapReady = false;

  const dispose = () => {
    for (const instance of instances) instance?.dispose();
    instances = [];
  };

  return {
    get hasData() {
      return charts.length > 0;
    },
    get needsMap() {
      return chartsNeedMap(charts);
    },
    get mapReady() {
      return mapReady;
    },
    setCharts(next) {
      charts = Array.isArray(next) ? next : [];
      return chartsNeedMap(charts);
    },
    async ensureMap() {
      if (mapReady || !chartsNeedMap(charts)) return mapReady;
      const geo = await loadChinaGeoJson();
      if (!geo) return false;
      deps.echarts.registerMap(CHINA_MAP_NAME, geo as never);
      mapReady = true;
      return true;
    },
    render() {
      dispose();
      charts.forEach((item, index) => {
        const el = deps.element(index);
        if (!el) return;
        const instance = deps.echarts.init(el) as unknown as { dispose: () => void; setOption: (o: unknown) => void; resize: () => void };
        instance.setOption(shapeChartOption(item) as never);
        instances.push(instance);
      });
    },
    dispose,
    resize() {
      for (const instance of instances) instance?.resize();
    },
  };
}
