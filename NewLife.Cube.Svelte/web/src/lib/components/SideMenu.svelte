<script lang="ts">
  /**
   * 递归侧栏菜单。
   *
   * 支持任意层级、当前项高亮、父级自动展开、外链新窗口与折叠态图标 flyout。
   */
  import { page } from '$app/state';
  import type { MenuItem } from '@newlifex/cube';
  import { findMenuChain, isMenuActive, menuHref } from '#lib/utils/menu.ts';
  import Icon from '#lib/components/Icon.svelte';
  import Self from '#lib/components/SideMenu.svelte';
  import { t } from '#lib/utils/i18n.ts';

  interface Props {
    menus: MenuItem[];
    collapsed?: boolean;
    depth?: number;
    /** 折叠态 flyout 显示完整子树 */
    flyout?: boolean;
  }

  let { menus, collapsed = false, depth = 0, flyout = false }: Props = $props();

  let openKeys = $state<Record<string, boolean>>({});

  const chainNames = $derived(new Set(findMenuChain(menus, page.url.pathname).map((item) => item.name)));

  $effect(() => {
    // 路径变化时展开当前菜单链
    void page.url.pathname;
    if (chainNames.size === 0) return;
    const next = { ...openKeys };
    let changed = false;
    for (const name of chainNames) {
      if (!next[name]) {
        next[name] = true;
        changed = true;
      }
    }
    if (changed) openKeys = next;
  });

  function toggle(name: string) {
    openKeys[name] = !openKeys[name];
  }

  function label(item: MenuItem): string {
    return item.displayName || item.name;
  }

  function childMenus(item: MenuItem): MenuItem[] {
    return (item.children ?? []) as MenuItem[];
  }

  function isOpen(item: MenuItem): boolean {
    return !!openKeys[item.name] || chainNames.has(item.name);
  }

  function itemClass(item: MenuItem): string {
    const active = isMenuActive(item.url, page.url.pathname) || (!!item.children?.length && chainNames.has(item.name));
    return active ? 'menu-row menu-row-active' : 'menu-row';
  }

  function indent(depthValue: number): string {
    return `${12 + depthValue * 14}px`;
  }
</script>

<nav class="side-menu" aria-label={$t('主菜单')}>
  {#each menus as item (item.id)}
    {@const href = menuHref(item.url)}
    {@const children = childMenus(item)}
    {#if children.length}
      <div class="menu-group">
        <button
          type="button"
          class={itemClass(item)}
          style="padding-left: {collapsed && !flyout ? 12 : indent(depth)}px"
          title={collapsed ? label(item) : undefined}
          aria-expanded={isOpen(item)}
          onclick={() => toggle(item.name)}
        >
          <Icon name={item.icon || item.name} class="menu-icon" />
          {#if !collapsed || flyout}
            <span class="menu-label">{label(item)}</span>
            <svg class="menu-caret" class:rotate-90={isOpen(item)} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
            </svg>
          {/if}
        </button>
        {#if !collapsed || flyout}
          {#if isOpen(item)}
            <Self menus={children} {collapsed} depth={depth + 1} {flyout} />
          {/if}
        {:else}
          <div class="menu-flyout">
            <div class="menu-flyout-title">{label(item)}</div>
            <Self menus={children} collapsed={false} depth={0} flyout={true} />
          </div>
        {/if}
      </div>
    {:else}
      <a
        class={itemClass(item)}
        style="padding-left: {collapsed && !flyout ? 12 : indent(depth)}px"
        href={href || '#'}
        title={collapsed ? label(item) : undefined}
        target={item.newWindow ? '_blank' : undefined}
        rel={item.newWindow ? 'noopener noreferrer' : undefined}
        onclick={(event) => !href && event.preventDefault()}
      >
        <Icon name={item.icon || item.name} class="menu-icon" />
        {#if !collapsed || flyout}
          <span class="menu-label">{label(item)}</span>
          {#if item.newWindow}
            <svg class="menu-external" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-label={$t('新窗口')}>
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5h5v5M19 5l-8 8M10 5H5v14h14v-5" />
            </svg>
          {/if}
        {/if}
      </a>
    {/if}
  {/each}
</nav>

<style>
  .side-menu {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 6px 0;
  }
  .menu-group {
    position: relative;
  }
  .menu-row {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 6px;
    color: #cbd5e1;
    font-size: 13px;
    line-height: 20px;
    text-align: left;
    transition: background-color 0.15s, color 0.15s;
    cursor: pointer;
  }
  .menu-row:hover {
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
  }
  .menu-row-active {
    background: rgba(99, 102, 241, 0.22);
    color: #fff;
    font-weight: 600;
  }
  :global(.menu-icon) {
    width: 17px;
    height: 17px;
    flex: none;
    opacity: 0.85;
  }
  .menu-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .menu-caret {
    width: 14px;
    height: 14px;
    flex: none;
    opacity: 0.7;
    transition: transform 0.15s;
  }
  .menu-external {
    width: 12px;
    height: 12px;
    flex: none;
    opacity: 0.7;
  }
  .menu-flyout {
    display: none;
    position: absolute;
    left: 100%;
    top: 0;
    z-index: 60;
    min-width: 200px;
    max-height: 70vh;
    overflow-y: auto;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.25);
  }
  .menu-group:hover > .menu-flyout,
  .menu-group:focus-within > .menu-flyout {
    display: block;
  }
  .menu-flyout-title {
    padding: 4px 10px 6px;
    font-size: 11px;
    color: var(--text-secondary);
    border-bottom: 1px solid var(--border);
    margin-bottom: 4px;
  }
  .menu-flyout :global(.menu-row) {
    color: var(--text);
    padding: 7px 10px;
  }
  .menu-flyout :global(.menu-row:hover) {
    background: var(--bg-secondary);
  }
  .menu-flyout :global(.menu-row-active) {
    background: var(--primary-weak, rgba(99, 102, 241, 0.12));
    color: var(--primary);
  }
</style>
