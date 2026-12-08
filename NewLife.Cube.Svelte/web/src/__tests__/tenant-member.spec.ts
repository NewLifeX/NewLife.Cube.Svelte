import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { applyQueryDefaults } from '#lib/utils/formDefaults.ts';
import {
  buildMemberEntryUrl,
  formatMemberTime,
  memberGuard,
  readMemberTenantId,
  toTenantMember,
} from '#lib/utils/tenantMember.ts';

describe('成员管理入口（SPA-63r）', () => {
  it('租户行生成成员管理入口，非法编号不生成', () => {
    expect(buildMemberEntryUrl(12)).toBe('/admin/tenantuser/manage?tenantId=12');
    expect(buildMemberEntryUrl('7')).toBe('/admin/tenantuser/manage?tenantId=7');
    expect(buildMemberEntryUrl(0)).toBe('');
    expect(buildMemberEntryUrl('abc')).toBe('');
    expect(readMemberTenantId('http://localhost/admin/tenantuser/manage?tenantId=9')).toBe(9);
  });

  it('成员行归一：兼容大小写字段、空时间与保护规则', () => {
    expect(toTenantMember({ Id: 3, UserId: 8, UserName: '张三', RoleNames: '管理员', Enable: true, CreateTime: '2026-01-02T03:04:05' })).toEqual({
      id: 3,
      userId: 8,
      userName: '张三',
      roleNames: '管理员',
      enable: true,
      joinTime: '2026-01-02 03:04:05',
    });
    expect(toTenantMember({ userId: 8 })).toBeNull();
    expect(formatMemberTime('0001-01-01T00:00:00')).toBe('-');
    expect(memberGuard({ id: 1, userId: 5, userName: '', roleNames: '', enable: true, joinTime: '' }, 5, 5)).toBe('admin');
    expect(memberGuard({ id: 1, userId: 6, userName: '', roleNames: '', enable: true, joinTime: '' }, 5, 6)).toBe('self');
    expect(memberGuard({ id: 1, userId: 7, userName: '', roleNames: '', enable: true, joinTime: '' }, 5, 6)).toBeNull();
  });

  it('新增表单按 tenantId 查询参数预填，不覆盖已有值与主键', () => {
    const fields = [
      { name: 'TenantId', typeName: 'Int32' } as DataField,
      { name: 'UserId', itemType: 'user', typeName: 'Int32' } as DataField,
      { name: 'Id', primaryKey: true, typeName: 'Int32' } as DataField,
      { name: 'Remark', typeName: 'String' } as DataField,
    ];
    const url = new URL('/Admin/TenantUser/add?tenantId=21&userId=5&id=99', 'http://localhost');
    expect(applyQueryDefaults(fields, url)).toEqual({ TenantId: '21', UserId: '5' });

    // 参数名大小写不敏感；已有值不覆盖
    expect(applyQueryDefaults(fields, { TENANTID: '8' }, { TenantId: 3 })).toEqual({});
    expect(applyQueryDefaults(fields, { tenantid: '8' })).toEqual({ TenantId: '8' });
    // 空查询串不产生预填
    expect(applyQueryDefaults(fields, new URL('/Admin/TenantUser/add', 'http://localhost'))).toEqual({});
    // 映射字段落到关联键
    const mapped = [{ name: 'RoleName', mapField: 'RoleId', typeName: 'Int32' } as DataField];
    expect(applyQueryDefaults(mapped, { roleId: '4' })).toEqual({ RoleId: '4' });
  });
});
