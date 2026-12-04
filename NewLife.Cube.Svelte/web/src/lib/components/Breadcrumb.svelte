<script lang="ts">
  /**
   * 面包屑：由菜单链生成，末级不可点击；首位为工作台。
   */
  import { t } from '#lib/utils/i18n.ts';
  import { menuHref } from '#lib/utils/menu.ts';
  import type { MenuItem } from '@newlifex/cube';

  interface Props {
    items: MenuItem[];
  }

  let { items = [] }: Props = $props();

  function label(item: MenuItem): string {
    return item.displayName || item.name;
  }
</script>

{#if items.length}
  <nav class="breadcrumb" aria-label={$t('面包屑')}>
    <a class="crumb" href="/" title={$t('工作台')}>
      <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" /></svg>
    </a>
    {#each items as item, index (item.id)}
      <span class="sep" aria-hidden="true">/</span>
      {#if index === items.length - 1 || !item.url}
        <span class="crumb crumb-current" aria-current="page">{label(item)}</span>
      {:else}
        <a class="crumb" href={menuHref(item.url)}>{label(item)}</a>
      {/if}
    {/each}
  </nav>
{/if}

<style>
  .breadcrumb {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
  }
  .crumb {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    color: inherit;
  }
  a.crumb:hover {
    color: var(--primary);
  }
  .crumb-current {
    color: var(--text);
    font-weight: 600;
  }
  .sep {
    opacity: 0.5;
  }
</style>
