/**
 * LOV 选项缓存。
 *
 * 后端 `/Cube/Lookup?codes=` 按枚举代码返回 `{ code: [{ Label, Value }] }`；
 * 同一会话内缓存，避免每个控件重复请求。
 */
import { getApi } from '#lib/api.ts';

/** 选项 */
export interface LookupOption {
  value: string;
  label: string;
}

const cache = new Map<string, LookupOption[]>();
const pending = new Map<string, Promise<LookupOption[]>>();

function normalize(rows: unknown): LookupOption[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    const value = item.Value ?? item.value ?? '';
    const label = item.Label ?? item.label ?? value;
    return { value: String(value), label: String(label) };
  });
}

/**
 * 加载枚举/LOV 选项。
 *
 * @param code 枚举代码
 * @returns 选项；失败返回空数组
 */
export async function loadLookupOptions(code?: string | null): Promise<LookupOption[]> {
  const key = (code ?? '').trim();
  if (!key) return [];
  const hit = cache.get(key);
  if (hit) return hit;
  const active = pending.get(key);
  if (active) return active;

  const task = (async () => {
    try {
      const res = await getApi().page.lookup(key);
      const payload = (res?.data ?? {}) as Record<string, unknown>;
      const options = normalize(payload[key]);
      cache.set(key, options);
      return options;
    } catch {
      cache.set(key, []);
      return [];
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, task);
  return task;
}

/** 清空缓存（测试与切换租户后使用） */
export function clearLookupCache(): void {
  cache.clear();
  pending.clear();
}
