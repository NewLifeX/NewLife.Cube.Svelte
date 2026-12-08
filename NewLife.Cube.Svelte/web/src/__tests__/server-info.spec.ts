import { describe, expect, it } from 'vitest';
import { widthRangeOf } from '#lib/utils/columnWidth.ts';

/**
 * SPA-55n 约定核对：系统信息/服务器信息页不得有独立「系统诊断」按钮。
 *
 * SPA 皮肤没有独立的系统信息页与服务器信息页（菜单由后端下发），诊断入口只在工作台，
 * 由 AI 助手承担。这里用源码扫描守门，防止后续把独立诊断按钮加回列表页/管理页。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const srcRoot = fileURLToPath(new URL('..', import.meta.url));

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
  it('不存在独立系统信息/服务器信息页，也没有内存回收与重启系统入口', () => {
    const files = walk(srcRoot);
    const pages = files.filter((file) => /\\routes\\/.test(file));
    expect(pages.some((file) => /server|systeminfo/i.test(file))).toBe(false);

    const offenders = pages.filter((file) => /重启|内存回收|RecycleMemory|RestartSystem/.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('诊断入口只在工作台的 AI 助手内，列表页与其它管理页不含独立诊断按钮', () => {
    const files = walk(srcRoot);
    const offenders = files.filter((file) => {
      if (file.endsWith(join('routes', '+page.svelte')) && !file.includes('admin')) return false;
      const text = readFileSync(file, 'utf8');
      return /ai-diagnose|runDiagnose|AiDiagnose/.test(text);
    });
    expect(offenders).toEqual([]);
  });

  it('列表字段取值容错：PascalCase 与 camelCase 元数据都能读出列宽区间', () => {
    const camel = widthRangeOf({ name: 'Remark', minWidth: 120, columnMaxWidth: 300 });
    const pascal = widthRangeOf({ name: 'Remark', MinWidth: 120, ColumnMaxWidth: 300 });
    expect(camel).toEqual({ min: 120, max: 300 });
    expect(pascal).toEqual({ min: 120, max: 300 });
  });
});
