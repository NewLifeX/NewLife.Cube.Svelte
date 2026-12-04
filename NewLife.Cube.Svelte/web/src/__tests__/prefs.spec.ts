import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { applyColumnPrefs, buildColumnPrefs, loadColumnPrefs, saveColumnPrefs, clearColumnPrefs } from '#lib/utils/prefs.ts';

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

const fields = [
  { name: 'Id', displayName: '编号' },
  { name: 'Name', displayName: '名称' },
  { name: 'Hidden', displayName: '隐藏列', visible: false },
  { name: 'Age', displayName: '年龄' },
] as DataField[];

describe('列偏好', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createStorage() });
  });

  it('按顺序排列并隐藏指定列，元数据不可见列保持隐藏', () => {
    const result = applyColumnPrefs(fields, { order: ['Age', 'name', 'Id'], hidden: ['id'] });
    expect(result.map((field) => field.name)).toEqual(['Age', 'Name', 'Id', 'Hidden']);
    expect(result.find((field) => field.name === 'Id')?.visible).toBe(false);
    expect(result.find((field) => field.name === 'Hidden')?.visible).toBe(false);
    expect(result.find((field) => field.name === 'Name')?.visible).toBe(true);
  });

  it('未登记的字段按原始顺序排在后面', () => {
    const result = applyColumnPrefs(fields, { order: ['Name'], hidden: [] });
    expect(result.map((field) => field.name)).toEqual(['Name', 'Id', 'Hidden', 'Age']);
  });

  it('保存与读取按页面路径隔离', () => {
    saveColumnPrefs('/School/Student', { order: ['Name'], hidden: ['Age'] });
    expect(loadColumnPrefs('/School/Student')).toEqual({ order: ['Name'], hidden: ['Age'] });
    expect(loadColumnPrefs('/School/Class')).toEqual({ order: [], hidden: [] });

    clearColumnPrefs('/School/Student');
    expect(loadColumnPrefs('/School/Student')).toEqual({ order: [], hidden: [] });
  });

  it('由字段和隐藏集合构建偏好', () => {
    const prefs = buildColumnPrefs(fields, ['hidden']);
    expect(prefs.order).toEqual(['Id', 'Name', 'Hidden', 'Age']);
    expect(prefs.hidden).toEqual(['Hidden']);
  });

  it('固定列持久化并在应用时写回字段', () => {
    saveColumnPrefs('/School/Student', { order: ['Id', 'Name'], hidden: [], fixed: { Name: 'left', Age: 'right' } });
    const loaded = loadColumnPrefs('/School/Student');
    expect(loaded.fixed).toEqual({ Name: 'left', Age: 'right' });

    const applied = applyColumnPrefs(fields, loaded);
    expect(applied.find((field) => field.name === 'Name')?.fixed).toBe('left');
    expect(applied.find((field) => field.name === 'Age')?.fixed).toBe('right');
    expect(applied.find((field) => field.name === 'Id')?.fixed).toBeUndefined();
  });
});
