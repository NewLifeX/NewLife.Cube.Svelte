<script lang="ts">
  /**
   * 消息中心：分类/已读/时间/关键字筛选，已读、处理、删除、全部已读；偏好与移动设备。
   *
   * 数据全部来自 `/Notify/*`，实时流由全局 store 维护，此页只展示连接状态。
   */
  import { onMount } from 'svelte';
  import { siteTitle } from '#lib/stores/app.ts';
  import { t } from '#lib/utils/i18n.ts';
  import {
    NOTIFY_CATEGORIES,
    NOTIFY_CHANNELS,
    categoryColor,
    categoryLabel,
    deleteNotify,
    fetchNotifyList,
    fetchNotifyPreferences,
    formatRelativeTime,
    handleNotify,
    levelColor,
    markAllNotifyRead,
    markNotifyRead,
    registerNotifyDevice,
    saveNotifyPreference,
    unregisterNotifyDevice,
    type NotifyItem,
    type NotifyPreference,
  } from '#lib/utils/notify.ts';
  import { refreshNotify, streamState, unreadCount } from '#lib/stores/notify.ts';
  import { toast } from '#lib/stores/toast.ts';
  import StatePage from '#lib/components/StatePage.svelte';

  type Tab = 'messages' | 'preferences' | 'devices';

  let tab = $state<Tab>('messages');
  let loading = $state(false);
  let error = $state('');
  let items: NotifyItem[] = $state([]);
  let total = $state(0);
  let pageIndex = $state(1);
  let pageSize = 20;

  let category = $state('');
  let readState = $state<'all' | 'unread' | 'read'>('all');
  let start = $state('');
  let end = $state('');
  let keyword = $state('');

  // 偏好
  let preferences: NotifyPreference[] = $state([]);
  let preferenceSaving = $state('');

  // 设备
  let deviceToken = $state('');
  let devicePlatform = $state('web');
  let deviceBusy = $state(false);

  const pages = $derived(Math.max(1, Math.ceil(total / pageSize)));

  const stateText = $derived(
    $streamState === 'online'
      ? $t('已连接')
      : $streamState === 'reconnecting'
        ? $t('重连中')
        : $streamState === 'connecting'
          ? $t('连接中')
          : $t('轮询兜底'),
  );

  async function load() {
    loading = true;
    error = '';
    try {
      const page = await fetchNotifyList({
        pageIndex,
        pageSize,
        category: category || undefined,
        read: readState === 'all' ? undefined : readState === 'read',
        start: start || undefined,
        end: end || undefined,
        key: keyword.trim() || undefined,
      });
      items = page.items;
      total = page.totalCount;
    } catch (e) {
      error = e instanceof Error ? e.message : $t('消息加载失败');
    } finally {
      loading = false;
    }
  }

  async function loadPreferences() {
    try {
      preferences = await fetchNotifyPreferences();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('偏好加载失败'));
    }
  }

  onMount(() => {
    void load();
    void loadPreferences();
  });

  function search() {
    pageIndex = 1;
    void load();
  }

  function reset() {
    category = '';
    readState = 'all';
    start = '';
    end = '';
    keyword = '';
    pageIndex = 1;
    void load();
  }

  function goPage(value: number) {
    if (value < 1 || value > pages) return;
    pageIndex = value;
    void load();
  }

  async function markRead(item: NotifyItem) {
    try {
      await markNotifyRead(item);
      item.read = true;
      await refreshNotify();
      toast.success($t('标记已读'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('操作失败'));
    }
  }

  async function markAll() {
    try {
      const count = await markAllNotifyRead();
      toast.success(`${$t('全部标记已读')}：${count}`);
      await Promise.all([refreshNotify(), load()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('操作失败'));
    }
  }

  async function handleItem(item: NotifyItem) {
    if (!item.bizId) {
      toast.warning($t('该消息没有业务编号，无法处理'));
      return;
    }
    try {
      await handleNotify(item.bizId, 'Handled');
      item.handled = true;
      toast.success($t('处理'));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('操作失败'));
    }
  }

  async function removeItem(item: NotifyItem) {
    try {
      await deleteNotify(item.id);
      toast.success($t('删除'));
      await Promise.all([load(), refreshNotify()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('操作失败'));
    }
  }

  async function toggleChannel(pref: NotifyPreference, channel: string) {
    const channels = new Set(pref.channels ?? []);
    if (channels.has(channel)) channels.delete(channel);
    else channels.add(channel);
    pref.channels = [...channels];
    preferenceSaving = pref.category;
    try {
      await saveNotifyPreference(pref.category, pref.channels);
      toast.success($t('保存成功'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('保存失败'));
    } finally {
      preferenceSaving = '';
    }
  }

  async function registerDevice() {
    if (!deviceToken.trim()) {
      toast.warning($t('请输入设备令牌'));
      return;
    }
    deviceBusy = true;
    try {
      await registerNotifyDevice(deviceToken.trim(), devicePlatform);
      toast.success($t('注册设备'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('操作失败'));
    } finally {
      deviceBusy = false;
    }
  }

  async function unregisterDevice() {
    if (!deviceToken.trim()) {
      toast.warning($t('请输入设备令牌'));
      return;
    }
    deviceBusy = true;
    try {
      await unregisterNotifyDevice(deviceToken.trim());
      toast.success($t('注销设备'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('操作失败'));
    } finally {
      deviceBusy = false;
    }
  }
</script>

<svelte:head>
  <title>{$t('消息中心')} - {$siteTitle}</title>
</svelte:head>

<div class="notify-page">
  <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1 class="text-xl font-bold">{$t('消息中心')}</h1>
      <p class="mt-1 text-xs" style="color: var(--text-secondary)">
        {$t('实时连接')}：<span style="color: {$streamState === 'online' ? 'var(--success)' : 'var(--warning)'}">{stateText}</span>
        · {$t('未读')} {$unreadCount}
      </p>
    </div>
    <div class="flex gap-2">
      <button type="button" class="btn btn-outline btn-sm" disabled={loading} onclick={() => load()}>{$t('刷新')}</button>
      <button type="button" class="btn btn-outline btn-sm" onclick={markAll}>{$t('全部标记已读')}</button>
    </div>
  </div>

  <div class="mb-3 flex gap-1 border-b" style="border-color: var(--border)">
    <button type="button" class="tab-btn" class:tab-btn-active={tab === 'messages'} onclick={() => (tab = 'messages')}>{$t('消息中心')}</button>
    <button type="button" class="tab-btn" class:tab-btn-active={tab === 'preferences'} onclick={() => (tab = 'preferences')}>{$t('偏好设置')}</button>
    <button type="button" class="tab-btn" class:tab-btn-active={tab === 'devices'} onclick={() => (tab = 'devices')}>{$t('设备')}</button>
  </div>

  {#if tab === 'messages'}
    <div class="card mb-3 p-3">
      <div class="flex flex-wrap items-end gap-3">
        <label class="filter-field">
          <span>{$t('分类')}</span>
          <select class="input py-1.5 text-xs" bind:value={category} onchange={search}>
            <option value="">{$t('全部')}</option>
            {#each NOTIFY_CATEGORIES as item (item)}
              <option value={item}>{categoryLabel(item)}</option>
            {/each}
          </select>
        </label>
        <label class="filter-field">
          <span>{$t('已读状态')}</span>
          <select class="input py-1.5 text-xs" bind:value={readState} onchange={search}>
            <option value="all">{$t('全部')}</option>
            <option value="unread">{$t('未读')}</option>
            <option value="read">{$t('已读')}</option>
          </select>
        </label>
        <label class="filter-field">
          <span>{$t('时间')}</span>
          <div class="flex items-center gap-1">
            <input class="input py-1.5 text-xs" type="date" bind:value={start} />
            <span class="text-[11px]">~</span>
            <input class="input py-1.5 text-xs" type="date" bind:value={end} />
          </div>
        </label>
        <label class="filter-field min-w-44 flex-1">
          <span>{$t('关键字')}</span>
          <input class="input py-1.5 text-xs" bind:value={keyword} onkeydown={(event) => event.key === 'Enter' && search()} placeholder={$t('请输入关键字')} />
        </label>
        <div class="flex gap-2">
          <button type="button" class="btn btn-primary btn-sm" onclick={search}>{$t('搜索')}</button>
          <button type="button" class="btn btn-outline btn-sm" onclick={reset}>{$t('重置')}</button>
        </div>
      </div>
    </div>

    {#if error}
      <StatePage status="500" message={error} compact actionText={$t('重试')} onAction={load} />
    {:else if loading}
      <div class="card py-12 text-center text-sm" style="color: var(--text-secondary)">{$t('加载中…')}</div>
    {:else if items.length === 0}
      <StatePage status="empty" title={$t('暂无消息')} compact showHome={false} />
    {:else}
      <div class="card overflow-hidden p-0">
        <ul>
          {#each items as item (item.id)}
            <li class="notify-row">
              <span class="notify-dot" style="background: {levelColor(item.level)}"></span>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-semibold" class:opacity-60={item.read}>{item.title || $t('通知')}</span>
                  {#if item.category}
                    <span class="rounded px-1.5 py-0.5 text-[10px]" style="background: {categoryColor(item.category)}1a; color: {categoryColor(item.category)}">
                      {categoryLabel(item.category)}
                    </span>
                  {/if}
                  {#if item.shared}
                    <span class="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-700">{$t('共享')}</span>
                  {/if}
                  {#if item.handled}
                    <span class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-700">{$t('处理')}</span>
                  {/if}
                  {#if !item.read}
                    <span class="rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] text-white">{$t('未读')}</span>
                  {/if}
                  <span class="ml-auto text-[11px]" style="color: var(--text-secondary)">{formatRelativeTime(item.createTime)}</span>
                </div>
                <p class="mt-1 whitespace-pre-line text-xs" style="color: var(--text-secondary)">{item.content || ''}</p>
                {#if item.link}
                  <a class="mt-1 inline-block text-[11px] underline" style="color: var(--primary)" href={item.link} target={/^https?:/i.test(item.link) ? '_blank' : undefined} rel="noopener noreferrer">{$t('查看全部')}</a>
                {/if}
              </div>
              <div class="flex flex-none flex-col items-end gap-1">
                {#if !item.read}
                  <button type="button" class="text-[11px] underline" onclick={() => markRead(item)}>{$t('标记已读')}</button>
                {/if}
                {#if item.bizId && !item.handled}
                  <button type="button" class="text-[11px] underline" onclick={() => handleItem(item)}>{$t('处理')}</button>
                {/if}
                <button type="button" class="text-[11px] text-red-600 underline" onclick={() => removeItem(item)}>{$t('删除')}</button>
              </div>
            </li>
          {/each}
        </ul>
      </div>

      <div class="mt-3 flex items-center justify-between">
        <span class="text-xs" style="color: var(--text-secondary)">{$t('合计')} {total} {$t('条')}</span>
        <div class="flex gap-1">
          <button type="button" class="btn btn-outline btn-sm" disabled={pageIndex <= 1} onclick={() => goPage(pageIndex - 1)}>{$t('上一页')}</button>
          <span class="px-2 py-1 text-xs">{pageIndex} / {pages}</span>
          <button type="button" class="btn btn-outline btn-sm" disabled={pageIndex >= pages} onclick={() => goPage(pageIndex + 1)}>{$t('下一页')}</button>
        </div>
      </div>
    {/if}
  {:else if tab === 'preferences'}
    <div class="card">
      <h2 class="mb-1 text-base font-semibold">{$t('偏好设置')}</h2>
      <p class="mb-4 text-xs" style="color: var(--text-secondary)">{$t('关闭渠道不影响站内消息，站内信始终保留。')}</p>
      <div class="space-y-4">
        {#each preferences as pref (pref.category)}
          <div class="pref-row">
            <div class="w-28 flex-none">
              <p class="text-sm font-medium">{categoryLabel(pref.category)}</p>
              <p class="text-[10px]" style="color: var(--text-secondary)">{pref.category}</p>
            </div>
            <div class="flex flex-wrap gap-4">
              {#each NOTIFY_CHANNELS as channel (channel.key)}
                <label class="inline-flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={(pref.channels ?? []).includes(channel.key)}
                    disabled={preferenceSaving === pref.category}
                    onchange={() => toggleChannel(pref, channel.key)}
                  />
                  {$t(channel.label)}
                </label>
              {/each}
            </div>
          </div>
        {/each}
        {#if preferences.length === 0}
          <p class="py-6 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
        {/if}
      </div>
    </div>
  {:else}
    <div class="card max-w-2xl">
      <h2 class="mb-1 text-base font-semibold">{$t('设备')}</h2>
      <p class="mb-4 text-xs" style="color: var(--text-secondary)">{$t('移动端推送设备注册/注销，令牌由客户端推送 SDK 提供。')}</p>
      <div class="space-y-3">
        <label class="block">
          <span class="mb-1 block text-xs" style="color: var(--text-secondary)">{$t('设备令牌')}</span>
          <input class="input" bind:value={deviceToken} placeholder={$t('请输入设备令牌')} />
        </label>
        <label class="block">
          <span class="mb-1 block text-xs" style="color: var(--text-secondary)">{$t('平台')}</span>
          <select class="input" bind:value={devicePlatform}>
            <option value="web">Web</option>
            <option value="android">Android</option>
            <option value="ios">iOS</option>
          </select>
        </label>
        <div class="flex gap-2">
          <button type="button" class="btn btn-primary btn-sm" disabled={deviceBusy} onclick={registerDevice}>{$t('注册设备')}</button>
          <button type="button" class="btn btn-outline btn-sm" disabled={deviceBusy} onclick={unregisterDevice}>{$t('注销设备')}</button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .notify-page {
    max-width: 1080px;
  }
  .tab-btn {
    border-bottom: 2px solid transparent;
    padding: 6px 12px;
    font-size: 13px;
    color: var(--text-secondary);
  }
  .tab-btn-active {
    border-color: var(--primary);
    color: var(--primary);
    font-weight: 600;
  }
  .filter-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 132px;
    font-size: 11px;
    color: var(--text-secondary);
  }
  .notify-row {
    display: flex;
    gap: 10px;
    border-bottom: 1px solid var(--border);
    padding: 12px 14px;
  }
  .notify-row:last-child {
    border-bottom: 0;
  }
  .notify-row:hover {
    background: var(--bg-secondary);
  }
  .notify-dot {
    margin-top: 6px;
    height: 8px;
    width: 8px;
    flex: none;
    border-radius: 999px;
  }
  .pref-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: flex-start;
    border-bottom: 1px solid var(--border);
    padding-bottom: 12px;
  }
  .pref-row:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }
</style>
