import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import {
  extractMapRows,
  isUserProvider,
  mapSearchParams,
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

  it('用户走 /Cube/UserSearch?key=，其它实体走 /api/{entity}?q= 并取前 20 条', () => {
    const user = readMapProvider(mapField({ mapProvider: { entity: 'User', key: 'Id', display: 'Name' } }))!;
    expect(isUserProvider(user)).toBe(true);
    expect(mapSearchParams(user, '张三')).toEqual({ key: '张三' });
    expect(mapSearchParams(user, '  ')).toEqual({});

    const tenant = readMapProvider(mapField())!;
    expect(isUserProvider(tenant)).toBe(false);
    expect(mapSearchUrl(tenant)).toBe('/api/Admin/Tenant');
    expect(mapSearchParams(tenant, '甲')).toEqual({ q: '甲', pageSize: 20 });
  });

  it('关联表列表接口地址与实测路由一致（Tenant / Department / Role 都在 Admin 区域）', () => {
    const tenant = readMapProvider(mapField())!;
    expect(mapSearchUrl(tenant)).toBe('/api/Admin/Tenant');
    const dept = readMapProvider(mapField({ mapProvider: { entity: 'Department', key: 'Id', display: 'Name' } }))!;
    expect(mapSearchUrl(dept)).toBe('/api/Admin/Department');
    const role = readMapProvider(mapField({ mapProvider: { entity: 'Role', key: 'Id', display: 'Name' } }))!;
    expect(mapSearchUrl(role)).toBe('/api/Admin/Role');
    // 提交的是 display 对应的值（主键在 key 上，显示字段在 display 上）
    expect(toMapOption(tenant, { Id: 3, Name: '默认租户', Code: 'default' })).toEqual({ value: 3, label: '默认租户' });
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
