<script lang="ts">
  import type { MenuItem } from '@newlifex/cube';
  import { leafMenus, menuHref } from '#lib/utils/menu.ts';
  import { t } from '#lib/utils/i18n.ts';

  interface Props {
    menus: MenuItem[];
    open: boolean;
    onSelect: (item: MenuItem) => void;
    onClose: () => void;
  }

  let { menus, open = $bindable(), onSelect, onClose }: Props = $props();

  let keyword = $state('');
  let activeIndex = $state(0);
  let inputEl: HTMLInputElement | null = $state(null);

  const allLeaves = $derived(leafMenus(menus));
  const rootNames = $derived(new Set(menus.map((item) => item.name)));
  const results = $derived.by(() => {
    let text = keyword.trim().toLowerCase();
    // `~` 只看一级菜单
    const rootsOnly = text.startsWith('~');
    if (rootsOnly) text = text.slice(1).trim();
    const source = rootsOnly ? menus : allLeaves;
    if (!text) return source.slice(0, 20);
    return source
      .filter((item) =>
        [item.name, item.displayName, item.pinYin, item.initials]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(text),
      )
      .slice(0, 50);
  });

  $effect(() => {
    if (open) {
      keyword = '';
      activeIndex = 0;
      requestAnimationFrame(() => inputEl?.focus());
    }
  });

  $effect(() => {
    if (activeIndex >= results.length) activeIndex = Math.max(0, results.length - 1);
  });

  function choose(item: MenuItem | undefined) {
    if (!item) return;
    open = false;
    onClose();
    onSelect(item);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.length) activeIndex = (activeIndex + 1) % results.length;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length) activeIndex = (activeIndex - 1 + results.length) % results.length;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[activeIndex]);
    } else if (event.key === 'Escape') {
      open = false;
      onClose();
    }
  }
</script>

{#if open}
  <div class="fixed inset-0 z-[3500] flex items-start justify-center bg-black/40 pt-[12vh]" role="dialog" aria-modal="true" aria-label={$t('搜索菜单')}>
    <button type="button" class="absolute inset-0" aria-label={$t('关闭')} onclick={() => { open = false; onClose(); }}></button>
    <div class="relative w-full max-w-xl overflow-hidden rounded-lg border shadow-2xl" style="background: var(--bg); border-color: var(--border)">
      <div class="flex items-center gap-2 border-b px-3 py-2" style="border-color: var(--border)">
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" /></svg>
        <input
          bind:this={inputEl}
          class="flex-1 bg-transparent text-sm outline-none"
          bind:value={keyword}
          placeholder={$t('搜索菜单')}
          onkeydown={onKeydown}
          data-testid="menu-search-input"
        />
        <kbd class="rounded border px-1.5 py-0.5 text-xs" style="border-color: var(--border); color: var(--text-secondary)">Esc</kbd>
      </div>
      <ul class="max-h-[50vh] overflow-y-auto py-1" data-testid="menu-search-results">
        {#if results.length === 0}
          <li class="px-4 py-6 text-center text-sm" style="color: var(--text-secondary)">{$t('未找到匹配菜单')}</li>
        {:else}
          {#each results as item, index (item.id)}
            <li>
              <button
                type="button"
                class="flex w-full items-center gap-3 px-4 py-2 text-left text-sm"
                style={index === activeIndex ? 'background: var(--bg-secondary)' : ''}
                onmouseenter={() => (activeIndex = index)}
                onclick={() => choose(item)}
                data-menu-url={menuHref(item.url)}
              >
                <span class="flex-1">
                  {item.displayName || item.name}
                  {#if rootNames.has(item.name) && item.children?.length}
                    <span class="ml-1 text-[10px]" style="color: var(--text-secondary)">{$t('全部')}</span>
                  {/if}
                </span>
                {#if item.newWindow}
                  <span class="text-[10px]" style="color: var(--text-secondary)">↗</span>
                {/if}
                <span class="text-xs" style="color: var(--text-secondary)">{menuHref(item.url)}</span>
              </button>
            </li>
          {/each}
        {/if}
      </ul>
      <div class="flex justify-between border-t px-3 py-1.5 text-xs" style="border-color: var(--border); color: var(--text-secondary)">
        <span>{$t('↑↓ 选择 · Enter 打开')} · ~ {$t('全部')}</span>
        <span>{$t('Ctrl + K 打开')}</span>
      </div>
    </div>
  </div>
{/if}