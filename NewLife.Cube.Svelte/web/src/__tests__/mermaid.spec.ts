import { describe, expect, it } from 'vitest';
import { normalizeMermaidCode, sanitizeMermaidCode } from '#lib/utils/mermaidRenderer.ts';

describe('Mermaid 规范化与安全过滤', () => {
  it('修复 HTML 实体与伪布局指令', () => {
    const code = 'flowchart TD\n  A &amp; B\n  layoutLR [x]\n  A --> B';
    const fixed = normalizeMermaidCode(code);
    expect(fixed).toContain('A & B');
    expect(fixed).not.toContain('layoutLR');
  });

  it('修复 Markdown 表格管道与连线混淆', () => {
    expect(normalizeMermaidCode('  |--> B')).toContain('  --> B');
  });

  it('剥离 script/iframe 与事件属性', () => {
    const sanitized = sanitizeMermaidCode('<script>alert(1)</script><div onclick="x">a</div>');
    expect(sanitized).not.toContain('<script>');
    expect(sanitized).not.toContain('onclick');
  });
});
