import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import {
  extractMapRows,
  isUserProvider,
  mapSearchArea,
  mapSearchParams,
  mapSearchUnavailableKey,
  mapSearchUrl,
  normalizeMapKey,
  normalizeMapOptions,
  readMapProvider,
  toMapOption,
} from '#lib/utils/mapProvider.ts';
import { resolveSearchControl, visibleSearchFields } from '#lib/utils/search.ts';

const mapField = (extra: Record<string, unknown> = {}) =>
  ({
    name: 'TenantId',
    displayName: '租户',
    typeName: 'Int32',
    mapField: 'TenantId',
    mapProvider: { entity: 'Tenant', key: 'Id', display: 'Name', table: 'Tenant' },
    ...extra,
  }) as DataField;

describe('关联字段远程模糊搜索（SPA-20r）', () => {
  it('读取 mapProvider，PascalCase 与 camelCase 都能取到', () => {
    expect(readMapProvider(mapField())).toEqual({ entity: 'Tenant', key: 'Id', display: 'Name', table: 'Tenant' });
    const pascal = mapField({ mapProvider: { Entity: 'User', Key: 'Id', Display: 'DisplayName' } });
    expect(readMapProvider(pascal)).toMatchObject({ entity: 'User', display: 'DisplayName' });
    expect(readMapProvider({ name: 'Score', typeName: 'Int32' } as DataField)).toBeNull();
    expect(readMapProvider(mapField({ mapProvider: { key: 'Id' } }))).toBeNull();
  });

  it('有 mapProvider 无数据源：不渲染数字区间，走远程模糊搜索', () => {
    const field = mapField();
    // 即便同时存在 Min/Max 成对字段，也不得退化成区间
    const fields = [field, { name: 'TenantIdMax', typeName: 'Int32' } as DataField];
    expect(resolveSearchControl(field, fields).control).toBe('map');
    expect(visibleSearchFields(fields).map((item) => item.name)).toContain('TenantId');
  });

  it('有 dataSource 的关联字段走下拉，无数据源无映射的纯数值列直接不渲染', () => {
    const withSource = mapField({ dataSource: { '1': '总部', '2': '分部' } });
    expect(resolveSearchControl(withSource, [withSource]).control).toBe('select');

    const plainNumber = { name: 'Score', typeName: 'Int32' } as DataField;
    expect(resolveSearchControl(plainNumber, [plainNumber]).control).toBe('hidden');
    expect(visibleSearchFields([plainNumber])).toEqual([]);
  });

  it('通用关键字参数是 key：所有实体（含用户）都按 key 检索，q 仅作兜底', () => {
    const user = readMapProvider(mapField({ mapProvider: { entity: 'User', key: 'Id', display: 'Name' } }))!;
    expect(isUserProvider(user)).toBe(true);

    const tenant = readMapProvider(mapField())!;
    expect(isUserProvider(tenant)).toBe(false);

    // 实测：q 对 Department/Role/Tenant 一律 0 行且不报错，key 才通用
    for (const provider of [user, tenant]) {
      expect(mapSearchParams(provider, 'admin')).toMatchObject({ key: 'admin', pageSize: 20 });
      // 空关键字不传关键字参数，只取前 20 条
      expect(mapSearchParams(provider, '  ')).toEqual({ pageSize: 20 });
    }
  });

  it('列表路由为 /api/{area}/{entity}（无 /Index）：Tenant/Department/Role 在 Admin，Area 在 Cube', () => {
    const tenant = readMapProvider(mapField())!;
    expect(mapSearchUrl(tenant)).toBe('/api/Admin/Tenant');
    expect(mapSearchArea(tenant)).toBe('Admin');

    const dept = readMapProvider(mapField({ mapProvider: { entity: 'Department', key: 'Id', display: 'Name' } }))!;
    expect(mapSearchUrl(dept)).toBe('/api/Admin/Department');

    const role = readMapProvider(mapField({ mapProvider: { entity: 'Role', key: 'Id', display: 'Name' } }))!;
    expect(mapSearchUrl(role)).toBe('/api/Admin/Role');

    // Area 属 Cube 区域，Admin 区会 404
    const area = readMapProvider(mapField({ mapProvider: { entity: 'Area', key: 'Id', display: 'Name' } }))!;
    expect(mapSearchUrl(area)).toBe('/api/Cube/Area');
    expect(mapSearchArea(area)).toBe('Cube');

    // 提交的是 display 对应的值（主键在 key 上，显示字段在 display 上）
    expect(toMapOption(tenant, { Id: 3, Name: '默认租户', Code: 'default' })).toEqual({ value: 3, label: '默认租户' });
  });

  it('非空关键字能命中候选，空结果有明确提示词条', async () => {
    // 用 mock 记录真实请求参数，验证「非空关键字 → key 参数 → 命中」
    const calls: Array<{ url: string; params: Record<string, unknown> }> = [];
    const tenant = readMapProvider(mapField())!;
    const fakeGet = async (url: string, options: { params: Record<string, unknown> }) => {
      calls.push({ url, params: options.params });
      // 模拟后端：只有 key 命中才返回候选（q 会被忽略）
      const hit = String(options.params.key ?? '').includes('默认');
      return { data: { code: 0, data: hit && options.params.key ? [{ Id: 1, Name: '默认租户' }] : [] } };
    };

    const res = await fakeGet(mapSearchUrl(tenant), { params: mapSearchParams(tenant, '默认') });
    expect(calls[0].url).toBe('/api/Admin/Tenant');
    expect(calls[0].params.key).toBe('默认');
    const options = normalizeMapOptions(tenant, res.data);
    expect(options).toEqual([{ value: 1, label: '默认租户' }]);

    const miss = normalizeMapOptions(tenant, { data: { code: 0, data: [] } });
    expect(miss).toEqual([]);
    expect(mapSearchUnavailableKey()).toBe('关联表不支持远程搜索，请改用其它筛选条件');
  });

  it('结果归一：显示 display 字段、截断 20 条、保留已选值', () => {
    const tenant = readMapProvider(mapField())!;
    const rows = Array.from({ length: 25 }, (_, index) => ({ Id: index + 1, Name: `租户${index + 1}` }));
    const options = normalizeMapOptions(tenant, { data: rows }, 2);
    expect(options).toHaveLength(20);
    expect(options[0]).toEqual({ value: 1, label: '租户1' });

    const missing = normalizeMapOptions(tenant, { data: rows }, 99);
    expect(missing[0]).toEqual({ value: 99, label: '#99' });

    expect(toMapOption(tenant, { Id: 3, name: '乙' })).toEqual({ value: 3, label: '乙' });
    expect(normalizeMapKey('7')).toBe(7);
    expect(normalizeMapKey('abc')).toBe('abc');
    expect(normalizeMapKey('')).toBeUndefined();
    expect(extractMapRows([{ Id: 1 }])).toEqual([{ Id: 1 }]);
    expect(extractMapRows({ data: { data: [{ Id: 2 }] } })).toEqual([{ Id: 2 }]);
  });
});
