import { writable, derived } from 'svelte/store';
import type { SiteConfig } from '@newlifex/cube';
import { tx, t } from '../utils/i18n.ts';

const THEME_KEY = 'cube-svelte.theme';
const COLLAPSED_KEY = 'cube-svelte.collapsed';
const LAYOUT_KEY = 'cube-svelte.layout';

/** 壳层布局：左右 / 上下 / 混合 */
export type LayoutMode = 'side' | 'top' | 'mix';

/** 主题模式：浅色 / 深色 / 跟随系统 */
export type ThemeMode = 'light' | 'dark' | 'system';

/** 归一化布局取值，非法值回退左右布局 */
export function normalizeLayout(value?: string | null): LayoutMode {
  const text = (value ?? '').trim().toLowerCase();
  return text === 'top' || text === 'mix' ? text : 'side';
}

/** 归一化主题取值，非法值回退浅色 */
export function normalizeTheme(value?: string | null): ThemeMode {
  const text = (value ?? '').trim().toLowerCase();
  return text === 'dark' || text === 'system' ? text : 'light';
}

/** 是否系统深色（SSR 与不支持 matchMedia 时返回 false） */
export function prefersDark(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** 主题模式是否应渲染为深色 */
export function resolveDark(mode: ThemeMode): boolean {
  return mode === 'dark' || (mode === 'system' && prefersDark());
}

function readStorage(key: string): string {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) ?? '' : '';
  } catch {
    return '';
  }
}

function writeStorage(key: string, value: string) {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    /* 隐私模式等存储不可用时忽略 */
  }
}

export const collapsed = writable(readStorage(COLLAPSED_KEY) === '1');
export const themeMode = writable<ThemeMode>(normalizeTheme(readStorage(THEME_KEY)));
export const layoutMode = writable<LayoutMode>(normalizeLayout(readStorage(LAYOUT_KEY)));
export const siteConfig = writable<SiteConfig | null>(null);

export const siteTitle = derived(
  [siteConfig, t],
  ([$c, $t]) => {
    const full = $c?.name || $t('魔方管理平台');
    // 侧栏与标题只显示产品名，皮肤标识留在登录页，避免窄侧栏截断
    return full.replace(/（[^）]*）|\([^)]*\)/g, '').trim() || full;
  },
);

/** 当前是否深色（themeMode + 系统偏好） */
export const darkMode = derived(themeMode, ($mode) => resolveDark($mode));

function applyTheme(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const dark = resolveDark(mode);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

themeMode.subscribe((mode) => {
  applyTheme(mode);
  writeStorage(THEME_KEY, mode);
});

collapsed.subscribe((v) => writeStorage(COLLAPSED_KEY, v ? '1' : '0'));
layoutMode.subscribe((v) => writeStorage(LAYOUT_KEY, v));

/** 切换主题并持久化 */
export function setTheme(mode: ThemeMode): void {
  themeMode.set(normalizeTheme(mode));
}

/** 切换布局并持久化 */
export function setLayout(mode: LayoutMode): void {
  layoutMode.set(normalizeLayout(mode));
}

/** 系统主题变化时刷新（仅 system 模式有视觉效果） */
if (typeof window !== 'undefined' && window.matchMedia) {
  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (resolveDark('system')) applyTheme('system');
    });
  } catch {
    /* 旧浏览器不支持 addEventListener 时忽略 */
  }
}
