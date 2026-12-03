/**
 * 轻量全局消息提示。
 *
 * 皮肤不引入组件库，跨页面反馈（保存成功、接口失败等）统一走本 store，由 ToastHost 渲染。
 */
import { writable } from 'svelte/store';

/** 消息类型 */
export type ToastKind = 'success' | 'error' | 'warning' | 'info';

/** 单条消息 */
export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

export const toasts = writable<ToastItem[]>([]);

let seq = 0;

/**
 * 推送一条消息，默认 3 秒后自动消失。
 *
 * @param kind 消息类型
 * @param text 提示文本
 * @param duration 显示时长（毫秒）
 * @returns 消息编号
 */
export function pushToast(kind: ToastKind, text: string, duration = 3000): number {
  const id = ++seq;
  toasts.update((list) => [...list, { id, kind, text }]);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => dismissToast(id), duration);
  }
  return id;
}

/** 移除指定消息 */
export function dismissToast(id: number) {
  toasts.update((list) => list.filter((item) => item.id !== id));
}

/** 常用快捷方法 */
export const toast = {
  success: (text: string) => pushToast('success', text),
  error: (text: string) => pushToast('error', text),
  warning: (text: string) => pushToast('warning', text),
  info: (text: string) => pushToast('info', text),
};
