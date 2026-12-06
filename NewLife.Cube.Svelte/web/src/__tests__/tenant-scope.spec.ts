import { describe, expect, it } from 'vitest';
import {
  TenantScope,
  isTenantUserRoute,
  normalizeTenantId,
  readTenantId,
  runScopedBatches,
  tenantParams,
  withTenantId,
  withTenantScope,
} from '#lib/utils/tenantScope.ts';

describe('租户列表 URL 上下文', () => {
  it('从 URL 读取正整数 tenantId，非法值归零', () => {
    expect(readTenantId('http://localhost/Admin/TenantUser?tenantId=12')).toBe(12);
    expect(readTenantId(new URL('http://localhost/Admin/TenantUser?tenantId=7'))).toBe(7);
    expect(readTenantId({ searchParams: new URLSearchParams('tenantId=3') })).toBe(3);
    expect(readTenantId('http://localhost/Admin/TenantUser')).toBe(0);
    expect(readTenantId('http://localhost/Admin/TenantUser?tenantId=0')).toBe(0);
    expect(readTenantId('http://localhost/Admin/TenantUser?tenantId=-1')).toBe(0);
    expect(readTenantId('http://localhost/Admin/TenantUser?tenantId=abc')).toBe(0);
    expect(readTenantId('')).toBe(0);
    expect(readTenantId(undefined)).toBe(0);
  });

  it('租户编号归一化只接受安全正整数', () => {
    expect(normalizeTenantId(' 5 ')).toBe(5);
    expect(normalizeTenantId(5)).toBe(5);
    expect(normalizeTenantId(1.5)).toBe(0);
    expect(normalizeTenantId(Number.MAX_SAFE_INTEGER + 1)).toBe(0);
    expect(normalizeTenantId(null)).toBe(0);
  });
});

describe('租户路由识别', () => {
  it('仅成员列表路由启用作用域，大小写不敏感', () => {
    expect(isTenantUserRoute('/Admin/TenantUser')).toBe(true);
    expect(isTenantUserRoute('/admin/tenantuser')).toBe(true);
    expect(isTenantUserRoute('/ADMIN/tEnAnTuSeR/')).toBe(true);
    expect(isTenantUserRoute('/Admin/TenantUser?tenantId=1')).toBe(true);
    expect(isTenantUserRoute('Admin/TenantUser')).toBe(true);
    expect(isTenantUserRoute('/Admin/UserOnline')).toBe(false);
    expect(isTenantUserRoute('/Admin/TenantUserLog')).toBe(false);
  });
});

describe('租户请求参数', () => {
  it('合并 tenantId 且不丢原有筛选条件', () => {
    const source = { q: '张三', Enable: true };
    const params = withTenantId(source, 9);
    expect(params).toEqual({ q: '张三', Enable: true, tenantId: 9 });
    expect(source).toEqual({ q: '张三', Enable: true });
  });

  it('覆盖大小写不同的 tenantId，避免旧表单把请求带到其他租户', () => {
    expect(withTenantId({ TenantId: 1, tenantID: 2, id: 3 }, 8)).toEqual({ id: 3, tenantId: 8 });
    expect(withTenantId({ TenantId: 1 }, 0)).toEqual({});
  });

  it('作用域快照的租户参数与 tenantParams 一致', () => {
    const scope = new TenantScope();
    const token = scope.enter('/Admin/TenantUser', 6);
    expect(tenantParams(token)).toEqual({ tenantId: 6 });
    expect(withTenantScope({ q: 'x' }, token)).toEqual({ q: 'x', tenantId: 6 });
    expect(tenantParams(scope.enter('/Admin/User', 0))).toEqual({});
  });

  it('没有租户上下文时 withTenantScope 不改动普通实体页的 TenantId 搜索条件', () => {
    const scope = new TenantScope();
    const token = scope.enter('/Admin/Order', 0);
    expect(withTenantScope({ TenantId: 7, q: 'x' }, token)).toEqual({ TenantId: 7, q: 'x' });
  });
});

describe('租户作用域代数', () => {
  it('同路由换租户后旧快照立即失效', () => {
    const scope = new TenantScope();
    const first = scope.enter('/Admin/TenantUser', 1);
    expect(scope.isCurrent(first)).toBe(true);

    const second = scope.enter('/Admin/TenantUser', 2);
    expect(scope.isCurrent(first)).toBe(false);
    expect(scope.isCurrent(second)).toBe(true);
  });

  it('A→B→A 返回 A 时，第一次 A 的旧请求仍失效', () => {
    const scope = new TenantScope();
    const firstA = scope.enter('/Admin/TenantUser', 1);
    scope.enter('/Admin/TenantUser', 2);
    const secondA = scope.enter('/Admin/TenantUser', 1);

    expect(secondA.tenantId).toBe(1);
    expect(secondA.generation).toBeGreaterThan(firstA.generation);
    expect(scope.isCurrent(firstA)).toBe(false);
    expect(scope.isCurrent(secondA)).toBe(true);
  });

  it('路由变化与离页 invalidate 都会让旧快照失效', () => {
    const scope = new TenantScope();
    const token = scope.enter('/Admin/TenantUser', 1);
    scope.enter('/Admin/User', 1);
    expect(scope.isCurrent(token)).toBe(false);

    const other = scope.enter('/Admin/User', 1);
    scope.invalidate();
    expect(scope.isCurrent(other)).toBe(false);
  });
});

describe('批处理逐批校验', () => {
  it('每批请求前都校验，换租户后不再发送剩余批次', async () => {
    const scope = new TenantScope();
    const token = scope.enter('/Admin/TenantUser', 1);
    const sent: number[][] = [];

    const status = await runScopedBatches(scope, token, [1, 2, 3, 4, 5], 2, async (batch) => {
      sent.push(batch);
      // 第一批发出后模拟用户切到租户 2
      if (sent.length === 1) scope.enter('/Admin/TenantUser', 2);
    });

    expect(sent).toEqual([[1, 2]]);
    expect(status).toBe('stale');
  });

  it('作用域未变化时完成全部批次，空列表直接完成', async () => {
    const scope = new TenantScope();
    const token = scope.enter('/Admin/TenantUser', 1);
    const sent: number[][] = [];

    const status = await runScopedBatches(scope, token, [1, 2, 3], 2, async (batch) => {
      sent.push(batch);
    });
    expect(sent).toEqual([[1, 2], [3]]);
    expect(status).toBe('completed');

    const empty = await runScopedBatches(scope, token, [], 2, async () => {
      throw new Error('empty batch should not send');
    });
    expect(empty).toBe('completed');
  });
});