import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { widthRangeOf } from '#lib/utils/columnWidth.ts';

/**
 * SPA-55n 守护测试：系统信息/服务器信息页不设独立「系统诊断」按钮，
 * 也不提供内存回收与重启系统。
 *
 * 现状：Svelte 皮肤没有独立的系统/服务器信息页，`/Admin/Sys` 走通用 `[...type]` 列表页，
 * 列表页只渲染搜索 / 表格 / 增删改查，天然不会出现诊断、回收、重启按钮。
 * 本测试把「天然满足」固化成约定：只要有人往列表页或 admin 页面加了这些入口，测试立即失败。
 * 允许的唯一诊断入口是工作台的 AI 助手（`routes/+page.svelte` 与 `lib/components/AiAssistant.svelte`）。
 */
const srcRoot = fileURLToPath(new URL('..', import.meta.url));
const routesRoot = join(srcRoot, 'routes');

/** 诊断/回收/重启入口特征。登录页只是宣传文案「AI 助手与系统诊断」与 `AiDiagnose` 无关，不计入 */
const FORBIDDEN = /ai-diagnose|runDiagnose|AiDiagnose|Recycle|Restart|内存回收|重启系统|系统诊断/;
/** 只扫运营页面（列表页 + admin），登录/注册等入口页的宣传文案不在验收范围 */
const SCOPE = /[\\/](\[\.\.\.type\]|admin)[\\/]/i;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      if (name === '__tests__') continue;
      walk(path, out);
    } else if (name.endsWith('.svelte')) {
      out.push(path);
    }
  }
  return out;
}

describe('SPA-55n 系统信息与服务器信息', () => {
  it('不存在独立的服务器信息/系统信息页面（/Admin/Sys 由通用列表页承接）', () => {
    const pages = walk(routesRoot);
    const independent = pages.filter((file) => /[\\/](server|sysinfo|systeminfo)[\\/]/i.test(file));
    expect(independent).toEqual([]);
  });

  it('列表页与 admin 页面不含独立诊断/内存回收/重启入口（AI 助手除外）', () => {
    const homePage = join(routesRoot, '+page.svelte');
    const offenders = walk(routesRoot)
      .filter((file) => file !== homePage && SCOPE.test(file))
      .filter((file) => FORBIDDEN.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('AI 诊断只在工作台出现，且不附带回收/重启动作', () => {
    const home = readFileSync(join(routesRoot, '+page.svelte'), 'utf8');
    expect(/AiDiagnose/.test(home)).toBe(true);
    expect(/Recycle|Restart|内存回收|重启系统/.test(home)).toBe(false);
  });

  it('列表字段取值容错：PascalCase 与 camelCase 元数据都能读出列宽区间', () => {
    const camel = widthRangeOf({ name: 'Remark', minWidth: 320, columnMaxWidth: 640 });
    const pascal = widthRangeOf({ name: 'Remark', MinWidth: 320, ColumnMaxWidth: 640 });
    expect(camel).toEqual({ min: 320, max: 640 });
    expect(pascal).toEqual({ min: 320, max: 640 });
  });
});
