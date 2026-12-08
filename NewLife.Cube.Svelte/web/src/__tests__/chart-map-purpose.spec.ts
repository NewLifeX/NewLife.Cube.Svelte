import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildMapVisualMap,
  hasMapSeries,
  hasScatterSeries,
  normalizeMapOption,
  normalizeProvinceName,
  toProvinceShortName,
  applyDefaultMapVisualMap,
} from '#lib/utils/chinaMap.ts';
import { detectPagePurpose, isConclusionField, isDetailField, sortAuditColumns } from '#lib/utils/pagePurpose.ts';
import { chartsNeedMap, createChartRunner, shapeChartOption } from '#lib/utils/chartRunner.ts';

describe('列表图表与离线地图（SPA-30r）', () => {
  it('行政区划名在全称与简称之间双向归一', () => {
    expect(toProvinceShortName('广东省')).toBe('广东');
    expect(toProvinceShortName('内蒙古自治区')).toBe('内蒙古');
    expect(toProvinceShortName('北京')).toBe('北京');
    expect(normalizeProvinceName('广东')).toBe('广东省');
    expect(normalizeProvinceName('香港特别行政区')).toBe('香港特别行政区');
    expect(toProvinceShortName('')).toBe('');
  });

  it('离线 GeoJSON 随包发布，省份简称与数据可以对齐', () => {
    const raw = readFileSync(fileURLToPath(new URL('../lib/assets/geo/china.json', import.meta.url)), 'utf8');
    const geo = JSON.parse(raw) as { type: string; features: Array<{ properties: { name: string } }> };
    expect(geo.type).toBe('FeatureCollection');
    const names = new Set(geo.features.map((item) => item.properties.name));
    expect(names.has(toProvinceShortName('广东省'))).toBe(true);
    expect(names.has(toProvinceShortName('新疆维吾尔自治区'))).toBe(true);
    expect(names.has(toProvinceShortName('黑龙江省'))).toBe(true);
  });

  it('识别地图与散点系列，地图数据名称归一后补注册名', () => {
    const option = {
      series: [
        { type: 'map', data: [{ name: '广东省', value: 3 }, { name: '北京', value: 1 }] },
        { type: 'scatter', coordinateSystem: 'geo', data: [[116.4, 39.9, 5]] },
      ],
    };
    expect(hasMapSeries(option)).toBe(true);
    expect(hasScatterSeries(option)).toBe(true);
    const normalized = normalizeMapOption(option) as { series: Array<Record<string, unknown>> };
    expect(normalized.series[0].map).toBe('china');
    expect(normalized.series[0].data).toEqual([{ name: '广东', value: 3 }, { name: '北京', value: 1 }]);
    expect(hasMapSeries({ series: [{ type: 'bar' }] })).toBe(false);
  });

  it('visualMap 按数量着色；已有配置时只补 seriesIndex', () => {
    const visualMap = buildMapVisualMap([{ value: 2 }, { value: 8 }], 1);
    expect(visualMap).toMatchObject({ type: 'continuous', min: 2, max: 8, seriesIndex: 1 });
    expect((visualMap.inRange as { color: string[] }).color.length).toBe(2);

    const withExisting = applyDefaultMapVisualMap({
      series: [{ type: 'bar' }, { type: 'map', data: [{ name: '广东', value: 1 }] }],
      visualMap: { min: 0, max: 10 },
    }) as { visualMap: Array<Record<string, unknown>> };
    expect(withExisting.visualMap[0]).toMatchObject({ min: 0, max: 10, seriesIndex: 1 });

    const filled = applyDefaultMapVisualMap({ series: [{ type: 'map', data: [{ name: '广东', value: 4 }] }] }) as {
      visualMap: Record<string, unknown>;
    };
    expect(filled.visualMap.seriesIndex).toBe(0);
  });

  it('图表入口按数据出现：无数据不显示，地图系列才注册离线地图', async () => {
    expect(chartsNeedMap([])).toBe(false);
    expect(chartsNeedMap([{ series: [{ type: 'bar' }] }])).toBe(false);
    expect(chartsNeedMap([{ option: { series: [{ type: 'map' }] } }])).toBe(true);

    const registered: string[] = [];
    const disposed: string[] = [];
    const fakeEcharts = {
      registerMap: (name: string) => registered.push(name),
      init: () => ({
        setOption: () => undefined,
        resize: () => undefined,
        dispose: () => disposed.push('instance'),
      }),
    } as unknown as typeof import('echarts');

    const runner = createChartRunner({ echarts: fakeEcharts, element: () => null });
    expect(runner.hasData).toBe(false);
    expect(runner.setCharts([])).toBe(false);
    expect(runner.needsMap).toBe(false);

    expect(runner.setCharts([{ series: [{ type: 'map', data: [{ name: '广东省', value: 2 }] }] }])).toBe(true);
    expect(runner.needsMap).toBe(true);
    expect(await runner.ensureMap()).toBe(true);
    expect(runner.mapReady).toBe(true);
    // 幂等：重复注册不重复加载
    expect(await runner.ensureMap()).toBe(true);
    expect(registered).toEqual(['china']);

    // 非地图图表不需要注册地图
    const plain = createChartRunner({ echarts: fakeEcharts, element: () => null });
    plain.setCharts([{ series: [{ type: 'bar' }] }]);
    expect(await plain.ensureMap()).toBe(false);

    runner.render();
    runner.dispose();
    expect(disposed).toEqual([]);
  });

  it('图表 option 整形：地图补 visualMap，其它类型原样返回', () => {
    const bar = { series: [{ type: 'bar', data: [1] }] };
    expect(shapeChartOption(bar)).toBe(bar);
    const shaped = shapeChartOption({ series: [{ type: 'map', data: [{ name: '广东省', value: 2 }] }] }) as {
      series: Array<Record<string, unknown>>;
      visualMap: Record<string, unknown>;
    };
    expect(shaped.series[0].data).toEqual([{ name: '广东', value: 2 }]);
    expect(shaped.visualMap.seriesIndex).toBe(0);
  });
});

describe('按用途设计页面（SPA-66r）', () => {
  it('日志类实体判定为审计场景，其它实体保持普通列表', () => {
    expect(detectPagePurpose({ entity: 'Log' })).toBe('audit');
    expect(detectPagePurpose({ entity: 'ActionLog' })).toBe('audit');
    expect(detectPagePurpose({ route: '/Admin/OAuthLog' })).toBe('audit');
    expect(detectPagePurpose({ entity: 'UserInfo', route: '/Admin/User' })).toBe('default');
    expect(detectPagePurpose({})).toBe('default');
  });

  it('结论列与详细信息列按语义识别（结论列只在审计页生效）', () => {
    expect(isConclusionField({ name: 'Success' }, true)).toBe(true);
    expect(isConclusionField({ name: 'Result' }, true)).toBe(true);
    expect(isConclusionField({ name: 'Kind' }, true)).toBe(true);
    expect(isConclusionField({ name: 'Name' }, true)).toBe(false);
    // status/state 是通用状态列，不再当结论
    expect(isConclusionField({ name: 'Status' }, true)).toBe(false);
    expect(isConclusionField({ name: 'State' }, true)).toBe(false);
    // 非审计页不标记结论列
    expect(isConclusionField({ name: 'Success' })).toBe(false);
    expect(isDetailField({ name: 'Remark' })).toBe(true);
    expect(isDetailField({ name: 'Detail', length: 400 })).toBe(true);
    expect(isDetailField({ name: 'Name' })).toBe(false);
  });

  it('审计页把结论列移到末列（紧跟操作列之前）；存在固定列时不重排', () => {
    // 后端真实顺序：Remark(320-640) / … / Success / Action / CreateTime / TraceId
    const fields = [{ name: 'Remark' }, { name: 'Success' }, { name: 'Action' }, { name: 'CreateTime' }, { name: 'TraceId' }];
    expect(sortAuditColumns(fields).map((item) => item.name)).toEqual(['Remark', 'Action', 'CreateTime', 'TraceId', 'Success']);
    expect(sortAuditColumns([{ name: 'Name' }]).map((item) => item.name)).toEqual(['Name']);
    // 固定列会按列序累加 sticky 偏移，重排就错位，因此原样返回
    const withFixed = [{ name: 'Id', fixed: 'left' }, { name: 'Success' }, { name: 'Name' }];
    expect(sortAuditColumns(withFixed).map((item) => item.name)).toEqual(['Id', 'Success', 'Name']);
  });
});
