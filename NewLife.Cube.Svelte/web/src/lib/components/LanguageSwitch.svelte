<script lang="ts">
  import type { SiteLanguageInfo } from '@newlifex/cube';
  import { language, switchLanguage, t } from '#lib/utils/i18n.ts';

  interface Props {
    options?: SiteLanguageInfo[];
    current?: string;
    locked?: boolean;
  }

  let { options = [], current = '', locked = false }: Props = $props();

  const value = $derived($language || current || '');

  function onChange(event: Event) {
    const next = (event.currentTarget as HTMLSelectElement).value;
    switchLanguage(next);
    // 菜单、实体与字段由后端按 Accept-Language 下发，刷新一次保证全站口径一致
    if (typeof window !== 'undefined') window.location.reload();
  }
</script>

{#if !locked}
  <label class="inline-flex items-center gap-1" title={$t('界面语言')}>
    <span class="sr-only">{$t('界面语言')}</span>
    <svg class="h-4 w-4" style="color: var(--text-secondary)" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.4 3.8 5.4 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.4-3.8-9S9.5 5.4 12 3z" />
    </svg>
    <select
      class="lang-select"
      value={value}
      onchange={onChange}
      data-testid="language-switch"
      aria-label={$t('界面语言')}
    >
      {#if options.length === 0}
        <option value="zh-CN">{$t('简体中文')}</option>
        <option value="en-US">English</option>
        <option value="ar-SA">العربية</option>
      {:else}
        {#each options as item (item.name)}
          <option value={item.name}>{item.nativeName || item.englishName || item.name}</option>
        {/each}
      {/if}
    </select>
  </label>
{/if}

<style>
  .lang-select {
    height: 30px;
    max-width: 108px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: transparent;
    color: var(--text-secondary);
    padding: 0 4px;
    font-size: 11px;
    outline: none;
  }
</style>