<script lang="ts">
  /**
   * 关联字段远程模糊选择（SPA-20r）。
   *
   * 搜索项只拿到 `mapProvider`（关联表行数超过 `MaxDropDownList`，后端未下发 dataSource）时，
   * 按关键字远程检索候选：用户实体走 `/Cube/UserSearch?key=`，其它实体走 `/api/{entity}?q=` 取前 20 条，
   * 显示 `mapProvider.display`，提交关联键。
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import type { DataField } from '@newlifex/cube';
  import { getApi } from '#lib/api.ts';
  import { t } from '#lib/utils/i18n.ts';
  import {
    isUserProvider,
    mapSearchParams,
    mapSearchUnavailableKey,
    mapSearchUrl,
    normalizeMapOptions,
    normalizeMapKey,
    readMapProvider,
    type MapOption,
  } from '#lib/utils/mapProvider.ts';

  interface Props {
    /** 触发按钮 id，便于 label 关联 */
    id?: string;
    /** 字段元数据（读取 mapProvider） */
    field: DataField;
    /** 当前关联键 */
    value?: number | string | null;
    /** 未选择时的提示文字 */
    placeholder?: string;
    /** 触发按钮测试标识 */
    testId?: string;
  }

  let { id, field, value = $bindable(), placeholder = '', testId }: Props = $props();

  const provider = $derived(readMapProvider(field));
  const label = $derived(field.displayName || field.name);
  const hint = $derived(placeholder || `${$t('请输入')}${$t(label)}`);

  let open = $state(false);
  let loading = $state(false);
  let query = $state('');
  let options = $state<MapOption[]>([]);
  /** 搜索失败原因（如实体不在 Admin 区域而 404、或未找到匹配项），空串表示无异常 */
  let errorText = $state('');
  let searchInput: HTMLInputElement | null = $state(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;

  const selectedKey = $derived(normalizeMapKey(value));
  const displayText = $derived.by(() => {
    if (selectedKey === undefined) return '';
    return options.find((item) => String(item.value) === String(selectedKey))?.label ?? `#${selectedKey}`;
  });

  async function load(keyword: string) {
    const current = ++seq;
    const meta = provider;
    errorText = '';
    if (!meta) {
      options = [];
      return;
    }
    const text = (keyword ?? '').trim();
    loading = true;
    try {
      const url = isUserProvider(meta) ? '/Cube/UserSearch' : mapSearchUrl(meta);
      // 通用关键字参数是 key（q 仅个别实体识别，已一并带上兜底）
      const res = await getApi().client.get(url, { params: mapSearchParams(meta, text) });
      if (current !== seq) return;
      options = normalizeMapOptions(meta, res?.data, selectedKey);
      // 非空关键字查不到候选时明确提示，避免看起来像「没有数据」
      if (text && options.length === 0) errorText = $t('未找到匹配项');
    } catch {
      if (current !== seq) return;
      options = [];
      // 远程搜索不可用（例如实体不在 Admin 区域）时给出明确提示，而不是静默空列表
      errorText = $t(mapSearchUnavailableKey());
    } finally {
      if (current === seq) loading = false;
    }
  }

  function scheduleLoad(keyword: string) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void load(keyword), 300);
  }

  async function openPopover() {
    open = true;
    query = '';
    void load('');
    await tick();
    searchInput?.focus();
  }

  function closePopover() {
    open = false;
    query = '';
  }

  function toggle() {
    if (open) closePopover();
    else void openPopover();
  }

  function choose(option: MapOption) {
    value = option.value;
    closePopover();
  }

  function clear(event: MouseEvent) {
    event.stopPropagation();
    value = undefined;
    closePopover();
  }

  function onSearchInput(event: Event) {
    query = (event.currentTarget as HTMLInputElement).value;
    scheduleLoad(query);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePopover();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const first = options[0];
      if (first) choose(first);
    }
  }

  onMount(() => {
    if (provider) void load('');
  });

  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });
</script>

<div class="map-select">
  <div class="map-control">
    <button
      {id}
      type="button"
      class="map-trigger"
      aria-haspopup="listbox"
      aria-expanded={open}
      data-testid={testId}
      onclick={toggle}
    >
      {#if displayText}
        <span class="map-value">{displayText}</span>
      {:else}
        <span class="map-placeholder">{hint}</span>
      {/if}
      <svg class="map-arrow" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
    </button>
    {#if selectedKey !== undefined}
      <button type="button" class="map-clear" title={$t('移除')} aria-label={$t('移除')} onclick={clear}>×</button>
    {/if}
  </div>

  {#if open}
    <button type="button" class="fixed inset-0 z-30 cursor-default" aria-label={$t('关闭')} onclick={closePopover}></button>
    <div class="map-pop" data-testid={testId ? `${testId}-pop` : undefined}>
      <div class="map-search-box">
        <input
          class="input map-search-input"
          type="text"
          value={query}
          placeholder={hint}
          autocomplete="off"
          bind:this={searchInput}
          oninput={onSearchInput}
          onkeydown={onKeydown}
          data-testid={testId ? `${testId}-search` : undefined}
        />
      </div>
      <div class="map-list" role="listbox">
        {#if loading}
          <p class="map-empty">{$t('加载中…')}</p>
        {:else if options.length === 0}
          <p class="map-empty" data-testid={testId ? `${testId}-empty` : undefined}>{errorText || $t('暂无数据')}</p>
        {:else}
          {#each options as option (String(option.value))}
            <button
              type="button"
              class="map-option"
              class:selected={String(option.value) === String(selectedKey)}
              role="option"
              aria-selected={String(option.value) === String(selectedKey)}
              onclick={() => choose(option)}
            >
              <span class="map-label">{option.label}</span>
            </button>
          {/each}
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .map-select {
    position: relative;
    min-width: 168px;
  }
  .map-control {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .map-trigger {
    display: flex;
    min-height: 34px;
    width: 100%;
    flex: 1;
    align-items: center;
    gap: 6px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    padding: 4px 8px;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .map-trigger:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .map-value {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .map-placeholder {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-secondary);
  }
  .map-arrow {
    margin-left: auto;
    height: 14px;
    width: 14px;
    flex: none;
    opacity: 0.6;
  }
  .map-clear {
    flex: none;
    border: 0;
    background: transparent;
    padding: 0 2px;
    font-size: 16px;
    line-height: 1;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .map-clear:hover {
    color: var(--text);
  }
  .map-pop {
    position: absolute;
    left: 0;
    top: 100%;
    z-index: 40;
    margin-top: 4px;
    width: 100%;
    min-width: 220px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18);
  }
  .map-search-box {
    border-bottom: 1px solid var(--border);
    padding: 6px;
  }
  .map-search-input {
    width: 100%;
    min-height: 32px;
    padding: 5px 8px;
    font-size: 12px;
  }
  .map-list {
    max-height: 220px;
    overflow-y: auto;
    padding: 4px;
  }
  .map-option {
    display: flex;
    width: 100%;
    align-items: center;
    border: 0;
    border-radius: 4px;
    background: transparent;
    padding: 5px 6px;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .map-option:hover,
  .map-option.selected {
    background: var(--bg-secondary);
  }
  .map-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .map-empty {
    padding: 8px;
    font-size: 12px;
    color: var(--text-secondary);
  }
</style>
