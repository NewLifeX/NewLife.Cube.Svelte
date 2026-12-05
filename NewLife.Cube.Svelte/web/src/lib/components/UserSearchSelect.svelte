<script lang="ts">
  /**
   * 远程用户模糊选择：`itemType=user` 的大基数关联搜索项。
   *
   * 输入用户名/昵称/手机号时调 `/Cube/UserSearch?key=` 取前 20 条建议，
   * 下拉显示名称与代码，提交用户编号；不预加载全量用户。
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import { getApi } from '#lib/api.ts';
  import { t } from '#lib/utils/i18n.ts';
  import {
    extractUserSearchRows,
    normalizeUserId,
    toUserSearchOption,
    type UserSearchOption,
  } from '#lib/utils/userSearch.ts';

  interface Props {
    /** 触发按钮 id，便于 label 关联 */
    id?: string;
    /** 当前用户编号 */
    value?: number | string | null;
    /** 未选择时的提示文字 */
    placeholder?: string;
    /** 触发按钮测试标识 */
    testId?: string;
    /** 选择变化回调 */
    onchange?: (value: number | undefined) => void;
  }

  let { id, value = $bindable(), placeholder = '', testId, onchange }: Props = $props();

  let open = $state(false);
  let loading = $state(false);
  let query = $state('');
  let options = $state<UserSearchOption[]>([]);
  let searchInput: HTMLInputElement | null = $state(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;

  const selectedId = $derived(normalizeUserId(value));
  const hint = $derived(placeholder || $t('请输入用户名'));
  const displayText = $derived.by(() => {
    if (!selectedId) return '';
    return options.find((item) => item.value === selectedId)?.label ?? `#${selectedId}`;
  });

  async function load(keyword: string) {
    const current = ++seq;
    loading = true;
    try {
      const res = await getApi().client.get('/Cube/UserSearch', {
        params: { key: keyword.trim() || undefined },
      });
      if (current !== seq) return;

      const list = extractUserSearchRows(res?.data)
        .map(toUserSearchOption)
        .filter((item): item is UserSearchOption => !!item);
      // 结果可能不含当前选中用户，保留原选项避免回显变成编号
      if (selectedId && !list.some((item) => item.value === selectedId)) {
        const selected = options.find((item) => item.value === selectedId) ?? {
          value: selectedId,
          name: `#${selectedId}`,
          code: '',
          label: `#${selectedId}`,
        };
        list.unshift(selected);
      }
      options = list;
    } catch {
      if (current === seq) options = [];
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
    if (options.length === 0) void load('');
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

  function choose(option: UserSearchOption) {
    value = option.value;
    onchange?.(option.value);
    closePopover();
  }

  function clear(event: MouseEvent) {
    event.stopPropagation();
    value = undefined;
    onchange?.(undefined);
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
    void load('');
  });

  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });
</script>

<div class="user-select">
  <div class="user-control">
    <button
      {id}
      type="button"
      class="user-trigger"
      aria-haspopup="listbox"
      aria-expanded={open}
      data-testid={testId}
      onclick={toggle}
    >
      {#if displayText}
        <span class="user-value">{displayText}</span>
      {:else}
        <span class="user-placeholder">{hint}</span>
      {/if}
      <svg class="user-arrow" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
    </button>
    {#if selectedId}
      <button type="button" class="user-clear" title={$t('移除')} aria-label={$t('移除')} onclick={clear}>×</button>
    {/if}
  </div>

  {#if open}
    <button type="button" class="fixed inset-0 z-30 cursor-default" aria-label={$t('关闭')} onclick={closePopover}></button>
    <div class="user-pop">
      <div class="user-search-box">
        <input
          class="input user-search-input"
          type="text"
          value={query}
          placeholder={$t('请输入用户名')}
          autocomplete="off"
          bind:this={searchInput}
          oninput={onSearchInput}
          onkeydown={onKeydown}
        />
      </div>
      <div class="user-list" role="listbox">
        {#if loading}
          <p class="user-empty">{$t('加载中…')}</p>
        {:else if options.length === 0}
          <p class="user-empty">{$t('暂无数据')}</p>
        {:else}
          {#each options as option (option.value)}
            <button
              type="button"
              class="user-option"
              class:selected={option.value === selectedId}
              role="option"
              aria-selected={option.value === selectedId}
              onclick={() => choose(option)}
            >
              <span class="user-name">{option.name || option.label}</span>
              {#if option.code}
                <span class="user-code">{option.code}</span>
              {/if}
            </button>
          {/each}
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .user-select {
    position: relative;
    min-width: 168px;
  }
  .user-control {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .user-trigger {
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
  .user-trigger:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .user-value {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .user-placeholder {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-secondary);
  }
  .user-arrow {
    margin-left: auto;
    height: 14px;
    width: 14px;
    flex: none;
    opacity: 0.6;
  }
  .user-clear {
    flex: none;
    border: 0;
    background: transparent;
    padding: 0 2px;
    font-size: 16px;
    line-height: 1;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .user-clear:hover {
    color: var(--text);
  }
  .user-pop {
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
  .user-search-box {
    border-bottom: 1px solid var(--border);
    padding: 6px;
  }
  .user-search-input {
    width: 100%;
    min-height: 32px;
    padding: 5px 8px;
    font-size: 12px;
  }
  .user-list {
    max-height: 220px;
    overflow-y: auto;
    padding: 4px;
  }
  .user-option {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    padding: 5px 6px;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .user-option:hover,
  .user-option.selected {
    background: var(--bg-secondary);
  }
  .user-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .user-code {
    flex: none;
    color: var(--text-secondary);
    font-size: 11px;
  }
  .user-empty {
    padding: 8px;
    font-size: 12px;
    color: var(--text-secondary);
  }
</style>
