<script lang="ts">
  import type { SiteLanguageInfo } from '@newlifex/cube';
  import { loadLanguage, saveLanguage } from '$lib/utils/language';

  interface Props {
    options?: SiteLanguageInfo[];
    current?: string;
    locked?: boolean;
  }

  let { options = [], current = '', locked = false }: Props = $props();

  const saved = $derived(loadLanguage() || current || '');

  function onChange(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value;
    saveLanguage(value);
    // 语言影响菜单、元数据与运行时消息，整页刷新保证口径一致
    if (typeof window !== 'undefined') window.location.reload();
  }
</script>

{#if !locked && options.length > 1}
  <label class="inline-flex items-center gap-1 text-sm" title="界面语言">
    <span class="sr-only">界面语言</span>
    <select class="rounded border bg-transparent px-1.5 py-1 text-xs" style="border-color: var(--border)" value={saved} onchange={onChange} data-testid="language-switch">
      {#each options as item}
        <option value={item.name}>{item.nativeName || item.englishName || item.name}</option>
      {/each}
    </select>
  </label>
{/if}
