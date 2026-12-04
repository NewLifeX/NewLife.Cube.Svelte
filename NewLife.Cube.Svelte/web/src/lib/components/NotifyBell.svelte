<script lang="ts">
  /**
   * 通知铃铛：未读数、最近消息、全部已读与消息中心入口。
   *
   * 浮层不阻塞页面；点击外部关闭。链接优先使用通知自带的 link。
   */
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { t } from '#lib/utils/i18n.ts';
  import { categoryColor, formatRelativeTime, levelColor, markAllNotifyRead, markNotifyRead } from '#lib/utils/notify.ts';
  import { refreshNotify, recentNotifications, streamState, unreadCount } from '#lib/stores/notify.ts';
  import { toast } from '#lib/stores/toast.ts';

  let open = $state(false);
  let busy = $state(false);

  const stateLabel = $derived(
    $streamState === 'online'
      ? $t('已连接')
      : $streamState === 'reconnecting'
        ? $t('重连中')
        : $streamState === 'connecting'
          ? $t('连接中')
          : $streamState === 'offline'
            ? $t('已断开')
            : $t('轮询兜底'),
  );

  const stateColor = $derived($streamState === 'online' ? '#16a34a' : $streamState === 'reconnecting' ? '#f59e0b' : '#94a3b8');

  onMount(() => {
    void refreshNotify(5);
  });

  async function openPanel() {
    open = !open;
    if (open) await refreshNotify(5);
  }

  async function openItem(id: number) {
    const item = $recentNotifications.find((entry) => entry.id === id);
    if (!item) return;
    if (!item.read) {
      try {
        await markNotifyRead(item);
        recentNotifications.update((list) => list.filter((entry) => entry.id !== id));
        unreadCount.update((count) => Math.max(0, count - 1));
      } catch {
        /* 已读失败不阻塞跳转 */
      }
    }
    open = false;
    if (item.link) {
      if (/^https?:/i.test(item.link)) window.open(item.link, '_blank', 'noopener');
      else await goto(item.link);
    } else {
      await goto('/notify');
    }
  }

  async function readAll() {
    if (busy) return;
    busy = true;
    try {
      const count = await markAllNotifyRead();
      toast.success(`${$t('全部标记已读')}：${count}`);
      await refreshNotify(5);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : $t('操作失败'));
    } finally {
      busy = false;
    }
  }
</script>

<div class="relative">
  <button
    type="button"
    class="relative rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800"
    aria-label={$t('通知')}
    data-testid="notify-bell"
    onclick={openPanel}
  >
    <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" />
    </svg>
    {#if $unreadCount > 0}
      <span class="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white" data-testid="notify-badge">
        {$unreadCount > 99 ? '99+' : $unreadCount}
      </span>
    {/if}
  </button>

  {#if open}
    <button type="button" class="fixed inset-0 z-40 cursor-default" aria-label={$t('关闭')} onclick={() => (open = false)}></button>
    <div class="absolute right-0 top-full z-50 mt-1 w-96 overflow-hidden rounded-lg border shadow-2xl" style="background: var(--bg); border-color: var(--border)" data-testid="notify-panel">
      <div class="flex items-center justify-between border-b px-4 py-2.5" style="border-color: var(--border)">
        <div class="flex items-center gap-2">
          <span class="text-sm font-semibold">{$t('通知')}</span>
          {#if $unreadCount > 0}
            <span class="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">{$unreadCount}</span>
          {/if}
        </div>
        <span class="inline-flex items-center gap-1 text-[11px]" style="color: var(--text-secondary)" title={$t('实时连接')}>
          <span class="inline-block h-1.5 w-1.5 rounded-full" style="background: {stateColor}"></span>
          {stateLabel}
        </span>
      </div>

      <div class="max-h-80 overflow-y-auto">
        {#if $recentNotifications.length === 0}
          <p class="px-4 py-10 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无新通知')}</p>
        {:else}
          <ul>
            {#each $recentNotifications as item (item.id)}
              <li class="border-b last:border-b-0" style="border-color: var(--border)">
                <button type="button" class="flex w-full gap-2 px-4 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50" onclick={() => openItem(item.id)}>
                  <span class="mt-1.5 h-2 w-2 flex-none rounded-full" style="background: {levelColor(item.level)}"></span>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center gap-2">
                      <span class="truncate text-sm font-medium">{item.title || $t('通知')}</span>
                      {#if item.category}
                        <span class="flex-none rounded px-1 text-[10px]" style="background: {categoryColor(item.category)}1a; color: {categoryColor(item.category)}">
                          {item.category}
                        </span>
                      {/if}
                      {#if !item.read}
                        <span class="ml-auto flex-none rounded-full bg-red-500 px-1 text-[9px] text-white">{$t('未读')}</span>
                      {/if}
                    </span>
                    <span class="mt-0.5 line-clamp-2 text-xs" style="color: var(--text-secondary)">{item.content || ''}</span>
                    <span class="mt-1 block text-[11px]" style="color: var(--text-secondary)">{formatRelativeTime(item.createTime)}</span>
                  </span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <div class="flex items-center justify-between border-t px-3 py-2" style="border-color: var(--border)">
        <button type="button" class="text-xs underline disabled:opacity-50" disabled={busy || $unreadCount === 0} onclick={readAll}>{$t('全部已读')}</button>
        <a class="text-xs font-medium" style="color: var(--primary)" href="/notify" onclick={() => (open = false)}>{$t('查看全部')}</a>
      </div>
    </div>
  {/if}
</div>
