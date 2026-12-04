<script lang="ts">
  /**
   * 顶部横向菜单（上下 / 混合布局）。
   *
   * 顶层水平排列，子菜单下拉；不引入第三方组件。外链追加图标并以新窗口打开。
   */
  import { page } from '$app/state';
  import type { MenuItem } from '@newlifex/cube';
  import { findMenuChain, isMenuActive, menuHref } from '#lib/utils/menu.ts';
  import Icon from '#lib/components/Icon.svelte';
  import { t } from '#lib/utils/i18n.ts';

  interface Props {
    menus: MenuItem[];
  }

  let { menus }: Props = $props();

  let openKey = $state<string | null>(null);

  const chain = $derived(findMenuChain(menus, page.url.pathname));
  const chainNames = $derived(new Set(chain.map((item) => item.name)));

  function label(item: MenuItem): string {
    return item.displayName || item.name;
  }

  /** 展开全部后代，带层级缩进 */
  function descendants(items: MenuItem[], depth = 0): Array<{ item: MenuItem; depth: number }> {
    const result: Array<{ item: MenuItem; depth: number }> = [];
    for (const item of items ?? []) {
      result.push({ item, depth });
      if (item.children?.length) result.push(...descendants(item.children as MenuItem[], depth + 1));
    }
    return result;
  }

  function isTopActive(item: MenuItem): boolean {
    if (chainNames.has(item.name)) return true;
    return isMenuActive(item.url, page.url.pathname);
  }
</script>

<nav class="top-menu" aria-label={$t('主导航')}>
  {#each menus as item (item.id)}
    {@const href = menuHref(item.url)}
    {@const children = (item.children ?? []) as MenuItem[]}
    <div class="top-group" onmouseleave={() => (openKey = null)}>
      {#if children.length}
        <button
          type="button"
          class="top-item"
          class:top-item-active={isTopActive(item)}
          aria-expanded={openKey === item.name}
          onclick={() => (openKey = openKey === item.name ? null : item.name)}
        >
          <Icon name={item.icon || item.name} class="h-4 w-4" />
          <span>{label(item)}</span>
          <svg class="h-3 w-3 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
        </button>
      {:else}
        <a
          class="top-item"
          class:top-item-active={isTopActive(item)}
          href={href || '#'}
          target={item.newWindow ? '_blank' : undefined}
          rel={item.newWindow ? 'noopener noreferrer' : undefined}
          onclick={(event) => !href && event.preventDefault()}
        >
          <Icon name={item.icon || item.name} class="h-4 w-4" />
          <span>{label(item)}</span>
          {#if item.newWindow}
            <svg class="h-3 w-3 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-label={$t('新窗口')}><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5h5v5M19 5l-8 8M10 5H5v14h14v-5" /></svg>
          {/if}
        </a>
      {/if}
      {#if children.length}
        <div class="top-dropdown" class:top-dropdown-open={openKey === item.name}>
          {#each descendants(children) as entry}
            {@const child = entry.item}
            <a
              class="top-dropdown-item"
              class:top-dropdown-active={isMenuActive(child.url, page.url.pathname)}
              style="padding-left: {12 + entry.depth * 14}px"
              href={menuHref(child.url) || '#'}
              target={child.newWindow ? '_blank' : undefined}
              rel={child.newWindow ? 'noopener noreferrer' : undefined}
              onclick={(event) => !child.url && event.preventDefault()}
            >
              <Icon name={child.icon || child.name} class="h-3.5 w-3.5 opacity-80" />
              <span class="flex-1 truncate">{label(child)}</span>
              {#if child.newWindow}
                <svg class="h-3 w-3 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5h5v5M19 5l-8 8M10 5H5v14h14v-5" /></svg>
              {/if}
            </a>
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</nav>

<style>
  .top-menu {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 2px;
    overflow: visible;
  }
  .top-group {
    position: relative;
  }
  .top-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 10px;
    border-radius: 6px;
    color: var(--text-secondary);
    font-size: 13px;
    white-space: nowrap;
    transition: background-color 0.15s, color 0.15s;
  }
  .top-item:hover {
    background: var(--bg-secondary);
    color: var(--text);
  }
  .top-item-active {
    background: rgba(99, 102, 241, 0.12);
    color: var(--primary);
    font-weight: 600;
  }
  .top-dropdown {
    display: none;
    position: absolute;
    left: 0;
    top: 100%;
    z-index: 50;
    min-width: 210px;
    max-height: 70vh;
    overflow-y: auto;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18);
  }
  .top-group:hover > .top-dropdown,
  .top-group:focus-within > .top-dropdown,
  .top-dropdown-open {
    display: block;
  }
  .top-dropdown-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 12px;
    border-radius: 5px;
    color: var(--text);
    font-size: 13px;
    white-space: nowrap;
  }
  .top-dropdown-item:hover {
    background: var(--bg-secondary);
  }
  .top-dropdown-active {
    background: rgba(99, 102, 241, 0.12);
    color: var(--primary);
    font-weight: 600;
  }
</style>
