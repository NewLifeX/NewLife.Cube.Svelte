// Svelte 皮肤「我的租户」工具单测：响应归一化、状态判定与认证接口接入
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fakeApi, saveTenant } = vi.hoisted(() => ({
  fakeApi: {
    client: { get: vi.fn(), post: vi.fn() },
  },
  saveTenant: vi.fn(),
}));

vi.mock('#lib/api.ts', () => ({ getApi: () => fakeApi }));
vi.mock('#lib/utils/tenant.ts', () => ({ saveTenant }));

import {
  apiErrorMessage,
  canReturnToSystemConsole,
  canSwitchTenant,
  currentTenantLabel,
  fetchTenantMemberships,
  formatTenantTime,
  isTenantEnabled,
  normalizeTenantMembershipResult,
  switchTenant,
  tenantLabel,
  tenantStatusKey,
} from '#lib/utils/myTenants.ts';
import { translate } from '#lib/utils/i18n.ts';

const payload = {
  enableTenant: true,
  currentTenantId: 1,
  tenantMode: 2,
  isSystemAdmin: true,
  items: [
    {
      tenantId: 1,
      code: 't1',
      name: '测试租户',
      enable: true,
      tenantEnable: true,
      roleNames: '管理员',
      joinTime: '2026-01-01T08:00:00',
      isCurrent: true,
      canSwitch: true,
    },
    {
      tenantId: 2,
      code: 't2',
      name: '研发租户',
      enable: true,
      tenantEnable: true,
      roleNames: '成员',
      joinTime: '2026-02-01T09:30:00',
      isCurrent: false,
      canSwitch: true,
    },
    {
      tenantId: 3,
      code: 't3',
      name: '停用关系租户',
      enable: false,
      tenantEnable: true,
      roleNames: '访客',
      joinTime: '0001-01-01T00:00:00',
      isCurrent: false,
      canSwitch: false,
    },
    {
      tenantId: 4,
      code: 't4',
      name: '停用租户',
      enable: true,
      tenantEnable: false,
      roleNames: '成员',
      joinTime: '2026-03-01T10:00:00',
      isCurrent: false,
      canSwitch: false,
    },
  ],
};

describe('我的租户工具', () => {
  beforeEach(() => {
    fakeApi.client.get.mockReset();
    fakeApi.client.post.mockReset();
    saveTenant.mockReset();
  });

  it('保留全部成员关系，包含停用成员与停用租户', () => {
    const result = normalizeTenantMembershipResult(payload);

    expect(result.enableTenant).toBe(true);
    expect(result.currentTenantId).toBe(1);
    expect(result.isSystemAdmin).toBe(true);
    expect(result.items).toHaveLength(4);
    expect(result.items.map((item) => item.tenantId)).toEqual([1, 2, 3, 4]);
    expect(result.items[2].enable).toBe(false);
    expect(result.items[2].tenantEnable).toBe(true);
    expect(result.items[3].tenantEnable).toBe(false);
  });

  it('兼容 PascalCase 字段并丢弃缺少租户编号的脏数据', () => {
    const result = normalizeTenantMembershipResult({
      EnableTenant: true,
      CurrentTenantId: 9,
      IsSystemAdmin: true,
      Items: [
        { TenantId: 9, Code: 'p1', Name: 'PascalCase', Enable: true, TenantEnable: true, CanSwitch: true },
        { Name: '缺少编号' },
      ],
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ tenantId: 9, code: 'p1', name: 'PascalCase', canSwitch: true });
  });

  it('按后端 canSwitch 判定切换权限，并排除当前租户', () => {
    const result = normalizeTenantMembershipResult(payload);
    const [current, switchable, disabledMember, disabledTenant] = result.items;

    expect(canSwitchTenant(switchable, result.currentTenantId)).toBe(true);
    expect(canSwitchTenant(current, result.currentTenantId)).toBe(false);
    expect(canSwitchTenant(disabledMember, result.currentTenantId)).toBe(false);
    expect(canSwitchTenant(disabledTenant, result.currentTenantId)).toBe(false);
  });

  it('系统管理员不在管理后台时可返回，当前在后台时不再显示入口', () => {
    const result = normalizeTenantMembershipResult(payload);
    expect(canReturnToSystemConsole(result)).toBe(true);

    const inConsole = normalizeTenantMembershipResult({ ...payload, currentTenantId: 0 });
    expect(canReturnToSystemConsole(inConsole)).toBe(false);
    expect(currentTenantLabel(inConsole)).toBe('管理后台');

    const normalUser = normalizeTenantMembershipResult({ ...payload, isSystemAdmin: false });
    expect(canReturnToSystemConsole(normalUser)).toBe(false);
  });

  it('提供名称、状态与日期显示口径', () => {
    const result = normalizeTenantMembershipResult(payload);
    const [current, , disabledMember, disabledTenant] = result.items;

    expect(tenantLabel(current)).toBe('测试租户');
    expect(tenantLabel({ tenantId: 7 })).toBe('#7');
    expect(isTenantEnabled(current)).toBe(true);
    expect(isTenantEnabled(disabledMember)).toBe(false);
    expect(tenantStatusKey(disabledMember)).toBe('成员已停用');
    expect(tenantStatusKey(disabledTenant)).toBe('租户已停用');
    expect(tenantStatusKey(current)).toBe('启用');
    expect(formatTenantTime(current.joinTime)).toBe('2026-01-01 08:00:00');
    expect(formatTenantTime('0001-01-01T00:00:00')).toBe('-');
    expect(formatTenantTime('')).toBe('-');
  });

  it('通过通用认证请求读取 /Auth/Tenants 并解包信封', async () => {
    fakeApi.client.get.mockResolvedValue({ data: { code: 0, data: payload } });

    const result = await fetchTenantMemberships();

    expect(fakeApi.client.get).toHaveBeenCalledWith('/Auth/Tenants');
    expect(result.items).toHaveLength(4);
  });

  it('读取失败时抛出后端消息', async () => {
    fakeApi.client.get.mockResolvedValue({ data: { code: 7, message: '租户接口不可用', data: null } });

    await expect(fetchTenantMemberships()).rejects.toThrow('租户接口不可用');
  });

  it('切换按后端绑定规则发送 query tenantId，并同步或清理本地租户码', async () => {
    fakeApi.client.post.mockResolvedValue({ data: { code: 0, message: 'ok', data: true } });

    await switchTenant(2, 't2');
    expect(fakeApi.client.post).toHaveBeenLastCalledWith('/Auth/SwitchTenant', undefined, { params: { tenantId: 2 } });
    expect(saveTenant).toHaveBeenLastCalledWith('t2');

    await switchTenant(0);
    expect(fakeApi.client.post).toHaveBeenLastCalledWith('/Auth/SwitchTenant', undefined, { params: { tenantId: 0 } });
    expect(saveTenant).toHaveBeenLastCalledWith('');

    await switchTenant(3);
    expect(saveTenant).toHaveBeenLastCalledWith('');
  });

  it('从 axios HTTP 400 响应体提取服务端业务消息', () => {
    const error = Object.assign(new Error('Request failed with status code 400'), {
      response: { status: 400, data: { code: 400, message: '租户已停用，无法切换' } },
    });

    expect(apiErrorMessage(error, '切换失败')).toBe('租户已停用，无法切换');
  });

  it('从 ApiError 结构与无业务消息场景提取消息', () => {
    const apiError = Object.assign(new Error('不允许切换到该租户'), {
      code: 7,
      response: { code: 7, message: '不允许切换到该租户' },
    });
    expect(apiErrorMessage(apiError, '切换失败')).toBe('不允许切换到该租户');

    const statusOnly = Object.assign(new Error('Request failed with status code 400'), {
      response: { status: 400, data: { code: 400 } },
    });
    expect(apiErrorMessage(statusOnly, '切换失败')).toBe('切换失败');
  });

  it('切换失败时不改本地租户码并透出后端消息', async () => {
    fakeApi.client.post.mockResolvedValue({ data: { code: 7, message: '不允许切换到该租户', data: false } });

    await expect(switchTenant(4, 't4')).rejects.toThrow('不允许切换到该租户');
    expect(saveTenant).not.toHaveBeenCalled();
  });

  it('租户页面新增词条具备阿拉伯语', () => {
    const keys = [
      '我的租户',
      '当前租户',
      '加入时间',
      '已停用',
      '成员已停用',
      '租户已停用',
      '不可切换',
      '暂无租户',
      '切换成功',
      '切换失败',
      '切换中...',
      '返回管理后台',
      '当前位于管理后台',
      '未开启多租户',
      '正在加载租户…',
      '查看你加入的全部租户，包含停用与不可切换项',
      '联系管理员将你加入租户后即可在此查看',
      '系统管理员可返回管理后台，菜单与数据会随租户刷新',
      '状态',
    ];

    for (const key of keys) {
      const arabic = translate(key, 'ar-SA');
      expect(arabic, key).not.toBe(key);
      expect(arabic, key).not.toBe(translate(key, 'en-US'));
    }

    // 页面还复用既有词条：必须断言具体阿语，避免仅回退英文也通过
    expect(translate('启用', 'ar-SA')).toBe('تفعيل');
    expect(translate('资料加载失败', 'ar-SA')).toBe('فشل تحميل الملف الشخصي');
  });
});