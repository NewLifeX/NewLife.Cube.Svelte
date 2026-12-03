import { writable, derived } from 'svelte/store';
import type { SiteConfig } from '@newlifex/cube';

const THEME_KEY = 'cube-svelte.theme';
const COLLAPSED_KEY = 'cube-svelte.collapsed';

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
export const darkMode = writable(readStorage(THEME_KEY) === 'dark');
export const siteConfig = writable<SiteConfig | null>(null);

export const siteTitle = derived(siteConfig, ($c) => $c?.name || '魔方管理平台');

// 深色模式切换并持久化
darkMode.subscribe((v) => {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', v);
  }
  writeStorage(THEME_KEY, v ? 'dark' : 'light');
});

collapsed.subscribe((v) => writeStorage(COLLAPSED_KEY, v ? '1' : '0'));
