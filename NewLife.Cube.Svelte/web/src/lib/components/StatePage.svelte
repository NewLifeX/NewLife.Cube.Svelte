<script lang="ts">
  /**
   * 统一状态页：403 / 404 / 429 / 500 / 加载 / 空态 / 暂不支持。
   *
   * 每种状态给出下一步动作；traceId 用于排查。页面不依赖具体路由，错误页与实体页共用。
   */
  import { t } from '#lib/utils/i18n.ts';

  interface Props {
    /** 状态码或语义状态 */
    status?: number | string;
    /** 标题；缺省按状态生成 */
    title?: string;
    /** 说明文字 */
    message?: string;
    /** 追踪编号 */
    traceId?: string;
    /** 主按钮文字与动作 */
    actionText?: string;
    onAction?: () => void;
    /** 是否显示返回首页 */
    showHome?: boolean;
    /** 紧凑模式（嵌入卡片内） */
    compact?: boolean;
  }

  let {
    status = 404,
    title = '',
    message = '',
    traceId = '',
    actionText = '',
    onAction,
    showHome = true,
    compact = false,
  }: Props = $props();

  const code = $derived(String(status).toLowerCase());

  const preset = $derived.by(() => {
    switch (code) {
      case '403':
        return { icon: '🔒', color: '#f59e0b', title: $t('没有权限'), text: $t('您没有访问该页面的权限') };
      case '404':
        return { icon: '🧭', color: '#6366f1', title: $t('未找到页面'), text: $t('没有找到该页面') };
      case '429':
        return { icon: '⏳', color: '#f59e0b', title: $t('请求过于频繁'), text: $t('请求过于频繁，请稍后再试') };
      case '500':
        return { icon: '🛠', color: '#ef4444', title: $t('服务器错误'), text: $t('服务器开小差了，请稍后重试') };
      case 'unsupported':
        return { icon: '🧩', color: '#64748b', title: $t('页面暂不支持'), text: $t('后端未提供该接口，当前皮肤显示说明页') };
      case 'loading':
        return { icon: '⏳', color: '#6366f1', title: $t('正在加载…'), text: '' };
      case 'empty':
        return { icon: '📭', color: '#64748b', title: $t('暂无数据'), text: '' };
      default:
        return { icon: '⚠️', color: '#f59e0b', title: $t('操作失败'), text: '' };
    }
  });

  function goHome() {
    if (typeof window !== 'undefined') window.location.assign('/');
  }

  function goBack() {
    if (typeof window !== 'undefined') history.back();
  }
</script>

<div class="state-page" class:compact>
  <div class="state-card">
    <div class="state-icon" style="background: {preset.color}1a; color: {preset.color}" aria-hidden="true">{preset.icon}</div>
    <h2 class="state-title">{title || preset.title}</h2>
    {#if message || preset.text}
      <p class="state-text">{message || preset.text}</p>
    {/if}
    {#if traceId}
      <p class="state-trace">{$t('追踪编号')}：<code>{traceId}</code></p>
    {/if}
    <div class="state-actions">
      {#if onAction}
        <button type="button" class="btn btn-primary btn-sm" onclick={onAction}>{actionText || $t('重试')}</button>
      {/if}
      {#if showHome}
        <button type="button" class="btn btn-outline btn-sm" onclick={goHome}>{$t('返回首页')}</button>
      {/if}
      <button type="button" class="btn btn-outline btn-sm" onclick={goBack}>{$t('返回上一页')}</button>
    </div>
  </div>
</div>

<style>
  .state-page {
    display: flex;
    min-height: 60vh;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
  .state-page.compact {
    min-height: 0;
    padding: 16px;
  }
  .state-card {
    width: 100%;
    max-width: 520px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--bg);
    padding: 32px 28px;
    text-align: center;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }
  .state-icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin: 0 auto 16px;
    border-radius: 16px;
    font-size: 26px;
  }
  .state-title {
    font-size: 18px;
    font-weight: 700;
  }
  .state-text {
    margin-top: 8px;
    color: var(--text-secondary);
    font-size: 14px;
    line-height: 1.7;
  }
  .state-trace {
    margin-top: 8px;
    color: var(--text-secondary);
    font-size: 12px;
  }
  .state-trace code {
    font-family: ui-monospace, Consolas, monospace;
  }
  .state-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 20px;
  }
</style>
