/**
 * AI 页面上下文：由实体列表页等页面写入，AiAssistant 发送对话时读取。
 *
 * 列表页 / 表单弹窗 / 详情弹窗共用同一个路由，靠本上下文区分 page/mode/id 与当前查询条件。
 */
import { writable, get } from 'svelte/store';

/** AI 页面上下文 */
export interface AiPageContext {
  /** 页面类型：list / form / detail */
  page: 'list' | 'form' | 'detail';
  /** 表单模式：add / edit */
  mode: 'add' | 'edit';
  /** 记录编号 */
  id: number | string;
  /** 当前搜索条件（发送时编码为后端 _query） */
  query: Record<string, unknown>;
}

/** 当前页面上下文 */
export const aiPageContext = writable<AiPageContext>({
  page: 'list',
  mode: 'add',
  id: 0,
  query: {},
});

/**
 * 更新页面上下文。
 *
 * @param patch 需要更新的字段
 */
export function setAiPageContext(patch: Partial<AiPageContext>): void {
  const current = get(aiPageContext);
  aiPageContext.set({
    ...current,
    ...patch,
    query: patch.query ? { ...patch.query } : current.query,
  });
}

/** 重置为列表页默认上下文 */
export function resetAiPageContext(): void {
  aiPageContext.set({ page: 'list', mode: 'add', id: 0, query: {} });
}
