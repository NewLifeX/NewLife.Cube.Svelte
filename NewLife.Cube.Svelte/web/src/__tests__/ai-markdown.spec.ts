import { describe, expect, it } from 'vitest';
import { renderAiMarkdown, sanitizeLinks } from '#lib/utils/aiMarkdown.ts';

describe('AI Markdown 渲染', () => {
  it('渲染 GFM 与单换行', () => {
    const html = renderAiMarkdown('**加粗**\n第二行');
    expect(html).toContain('<strong>加粗</strong>');
    expect(html).toContain('<br>');
  });

  it('转义 raw HTML，防止注入', () => {
    const html = renderAiMarkdown('<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('代码块内容转义并保留语言标记', () => {
    const html = renderAiMarkdown('```html\n<b>x</b>\n```');
    expect(html).toContain('language-html');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('过滤危险链接协议', () => {
    expect(sanitizeLinks('<a href="javascript:alert(1)">x</a>')).toContain('href="#"');
    expect(sanitizeLinks('<a href="https://newlifex.com">x</a>')).toContain('https://newlifex.com');
    expect(sanitizeLinks('<img src="data:text/html;base64,xx">')).toContain('src="#"');
  });

  it('空文本返回空串', () => {
    expect(renderAiMarkdown('')).toBe('');
  });
});
