/**
 * HTML 消毒。
 *
 * 仅用于必须渲染富文本的场景（站点版权、验证码 SVG、详情 HTML/富文本预览）。
 * 采用标签与属性白名单，移除脚本、事件属性与危险协议；无 DOM 环境（SSR/单测）用正则兜底。
 */

/** 允许保留的标签 */
const ALLOWED_TAGS = new Set([
  'a',
  'abbr',
  'b',
  'blockquote',
  'br',
  'code',
  'div',
  'em',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
  'svg',
  'path',
  'g',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'defs',
  'clippath',
  'mask',
  'lineargradient',
  'radialgradient',
  'stop',
  'use',
]);

/** 允许保留的属性 */
const ALLOWED_ATTRS = new Set([
  'href',
  'src',
  'alt',
  'title',
  'class',
  'style',
  'width',
  'height',
  'viewbox',
  'viewBox',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'd',
  'cx',
  'cy',
  'r',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'points',
  'rx',
  'ry',
  'transform',
  'target',
  'rel',
  'colspan',
  'rowspan',
  'id',
  'offset',
  'stop-color',
  'stop-opacity',
  'opacity',
  'xmlns',
  'aria-label',
  'aria-hidden',
  'focusable',
]);

/** 移除的危险标签（连同内容） */
const DROP_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'object',
  'embed',
  'link',
  'meta',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'base',
  'template',
]);

function isSafeUrl(value: string): boolean {
  const url = value.trim().replace(/[\u0000-\u001f\u007f]/g, '');
  if (!url) return true;
  if (/^(https?:|mailto:|tel:|#|\/|\.)/i.test(url)) return true;
  // 仅允许图片内联 data
  return /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(url);
}

function isSafeStyle(value: string): boolean {
  return !/expression\s*\(|javascript:|url\s*\(\s*['"]?\s*(javascript|data):/i.test(value);
}

/**
 * 消毒 HTML 字符串。
 *
 * @param html 原始 HTML
 * @returns 安全 HTML
 */
export function sanitizeHtml(html: unknown): string {
  if (html === null || html === undefined) return '';
  const source = String(html);
  if (!source) return '';

  if (typeof DOMParser === 'undefined') return sanitizeByRegex(source);

  const doc = new DOMParser().parseFromString(`<div id="root">${source}</div>`, 'text/html');
  const root = doc.getElementById('root');
  if (!root) return sanitizeByRegex(source);

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 3) continue;
      if (child.nodeType !== 1) {
        child.remove();
        continue;
      }
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      if (DROP_TAGS.has(tag)) {
        el.remove();
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        // 未列入白名单的标签保留文本内容，去掉标签本身
        const text = doc.createTextNode(el.textContent ?? '');
        el.replaceWith(text);
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value;
        if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
          el.removeAttribute(attr.name);
          continue;
        }
        if (!ALLOWED_ATTRS.has(attr.name) && !ALLOWED_ATTRS.has(name)) {
          el.removeAttribute(attr.name);
          continue;
        }
        if ((name === 'href' || name === 'src') && !isSafeUrl(value)) {
          el.setAttribute(attr.name, '#');
          continue;
        }
        if (name === 'style' && !isSafeStyle(value)) {
          el.removeAttribute(attr.name);
        }
      }
      if (tag === 'a' && el.getAttribute('target') === '_blank') {
        el.setAttribute('rel', 'noopener noreferrer');
      }
      walk(el);
    }
  };

  walk(root);
  return root.innerHTML;
}

/** 无 DOM 时的正则兜底：删除危险标签与事件属性 */
function sanitizeByRegex(html: string): string {
  return html
    .replace(/<\s*(script|style|iframe|object|embed|form|link|meta|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|form|link|meta|base)[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src)\s*=\s*("|')\s*(javascript|vbscript|data:text\/html)[^"']*\2/gi, ' $1="#"');
}

/**
 * 文件名安全化：去掉路径分隔符与控制字符，保留中英文、数字、点、横线与下划线。
 *
 * @param name 原始文件名
 * @returns 安全文件名
 */
export function sanitizeFilename(name: unknown): string {
  const text = String(name ?? '').trim();
  const base = text.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\u0000-\u001f<>:"|?*]/g, '_').replace(/\s+/g, ' ').trim();
  return cleaned || 'file';
}
