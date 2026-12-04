import { describe, expect, it, beforeEach, vi } from 'vitest';
import { languageHeaders, loadLanguage, saveLanguage } from '#lib/utils/language.ts';
import { loadTenant, saveTenant, tenantHeaders } from '#lib/utils/tenant.ts';

function createStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  } as unknown as Storage;
}

describe('语言与租户偏好', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createStorage() });
    vi.stubGlobal('localStorage', (globalThis as unknown as { window: { localStorage: Storage } }).window.localStorage);
  });

  it('语言写入官方存储键并转为 Accept-Language', () => {
    expect(loadLanguage()).toBe('');
    expect(languageHeaders()).toEqual({});
    saveLanguage('en-US');
    expect(loadLanguage()).toBe('en-US');
    expect(languageHeaders()).toEqual({ 'Accept-Language': 'en-US' });
    saveLanguage('');
    expect(loadLanguage()).toBe('');
  });

  it('租户编码转为 X-Tenant 头', () => {
    expect(tenantHeaders()).toEqual({});
    saveTenant('acme');
    expect(loadTenant()).toBe('acme');
    expect(tenantHeaders()).toEqual({ 'X-Tenant': 'acme' });
    saveTenant('');
    expect(tenantHeaders()).toEqual({});
  });
});
