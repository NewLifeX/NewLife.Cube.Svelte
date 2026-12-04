import { describe, expect, it } from 'vitest';
import {
  buildNotifyStreamUrl,
  categoryColor,
  categoryLabel,
  formatRelativeTime,
  levelColor,
  NOTIFY_CATEGORIES,
  NOTIFY_CHANNELS,
} from '#lib/utils/notify.ts';
import { normalizeLayout, normalizeTheme, resolveDark } from '#lib/stores/app.ts';
import { nextReconnectDelay, RECONNECT_DELAYS } from '#lib/stores/notify.ts';

describe('通知展示', () => {
  it('分类与级别映射到稳定文案和颜色', () => {
    expect(categoryLabel('System')).toBe('系统');
    expect(categoryLabel('security')).toBe('安全');
    expect(categoryLabel(undefined)).toBe('系统');
    expect(categoryColor('Security')).toBe('#ef4444');
    expect(levelColor('Error')).toBe('#ef4444');
    expect(levelColor('Info')).toBe('#0ea5e9');
    expect(NOTIFY_CATEGORIES).toHaveLength(5);
    expect(NOTIFY_CHANNELS.map((item) => item.key)).toContain('InApp');
  });

  it('相对时间按分钟/小时/天递减', () => {
    const now = new Date('2026-12-04T12:00:00').getTime();
    expect(formatRelativeTime('2026-12-04 11:59:30', now)).toBe('刚刚');
    expect(formatRelativeTime('2026-12-04 11:30:00', now)).toBe('30 分钟前');
    expect(formatRelativeTime('2026-12-04 09:00:00', now)).toBe('3 小时前');
    expect(formatRelativeTime('2026-12-02 09:00:00', now)).toBe('2 天前');
    expect(formatRelativeTime('')).toBe('');
  });

  it('SSE 地址携带一次性 ticket，不携带访问令牌', () => {
    const url = buildNotifyStreamUrl('abc', 12);
    expect(url).toBe('/Notify/Stream?ticket=abc&lastId=12');
    expect(url).not.toContain('token');
    expect(buildNotifyStreamUrl('abc')).toBe('/Notify/Stream?ticket=abc');
  });

  it('重连按 3s→6s→12s→30s 退避并封顶', () => {
    expect(nextReconnectDelay(0)).toBe(3000);
    expect(nextReconnectDelay(1)).toBe(6000);
    expect(nextReconnectDelay(2)).toBe(12000);
    expect(nextReconnectDelay(3)).toBe(30000);
    expect(nextReconnectDelay(99)).toBe(RECONNECT_DELAYS[RECONNECT_DELAYS.length - 1]);
  });
});

describe('布局与主题偏好', () => {
  it('非法值回退默认', () => {
    expect(normalizeLayout('side')).toBe('side');
    expect(normalizeLayout('TOP')).toBe('top');
    expect(normalizeLayout('mix')).toBe('mix');
    expect(normalizeLayout('unknown')).toBe('side');
    expect(normalizeTheme('dark')).toBe('dark');
    expect(normalizeTheme('system')).toBe('system');
    expect(normalizeTheme('x')).toBe('light');
  });

  it('深色解析', () => {
    expect(resolveDark('dark')).toBe(true);
    expect(resolveDark('light')).toBe(false);
    expect(resolveDark('system')).toBe(false);
  });
});
