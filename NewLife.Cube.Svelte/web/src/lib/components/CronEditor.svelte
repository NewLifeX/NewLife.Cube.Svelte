<script lang="ts">
  /**
   * Cron 表达式编辑器（SPA-34r）。
   *
   * `itemType=cron` 的表单字段不再用纯文本框：六段输入（秒 分 时 日 月 周）+ 常用模板一键套用
   * + 当前表达式的人话预览；星期支持 MON 等缩写，提交前统一归一为数字；段数不足给出提示。
   */
  import { t } from '#lib/utils/i18n.ts';
  import {
    CRON_PRESETS,
    CRON_RANGES,
    CRON_SEGMENTS,
    cronSegments,
    describeCron,
    joinCronSegments,
    normalizeCron,
    validateCron,
  } from '#lib/utils/cron.ts';

  interface Props {
    /** 当前表达式 */
    value?: string | null;
    /** 只读 */
    disabled?: boolean;
  }

  let { value = $bindable(''), disabled = false }: Props = $props();

  /** 段名（词条键） */
  const SEGMENT_LABELS: Record<(typeof CRON_SEGMENTS)[number], string> = {
    second: '秒',
    minute: '分',
    hour: '时',
    day: '日',
    month: '月',
    week: '周',
  };

  const current = $derived(normalizeCron(value));
  const segments = $derived(cronSegments(current));
  const summary = $derived(describeCron(current));
  const error = $derived(current ? validateCron(current) : '');

  function commit(next: string) {
    if (disabled) return;
    value = normalizeCron(next);
  }

  function onSegmentChange(index: number, event: Event) {
    const parts = [...segments];
    parts[index] = (event.currentTarget as HTMLInputElement).value;
    commit(joinCronSegments(parts));
  }

  function onRawChange(event: Event) {
    commit((event.currentTarget as HTMLInputElement).value);
  }
</script>

<div class="cron-editor" class:is-disabled={disabled} data-testid="cron-editor">
  <div class="cron-presets">
    {#each CRON_PRESETS as preset (preset.expression)}
      <button
        type="button"
        class="cron-preset"
        class:cron-preset-active={current === preset.expression}
        {disabled}
        data-testid={`cron-preset-${preset.expression.replace(/\s+/g, '_')}`}
        onclick={() => commit(preset.expression)}
      >{$t(preset.label)}</button>
    {/each}
  </div>

  <div class="cron-segments">
    {#each CRON_SEGMENTS as segment, index (segment)}
      <label class="cron-segment">
        <span class="cron-segment-label">{$t(SEGMENT_LABELS[segment])}</span>
        <input
          class="input cron-segment-input"
          type="text"
          value={segments[index]}
          placeholder={CRON_RANGES[segment]}
          {disabled}
          data-testid={`cron-segment-${segment}`}
          onchange={(event) => onSegmentChange(index, event)}
        />
      </label>
    {/each}
  </div>

  <label class="cron-raw">
    <span class="cron-segment-label">{$t('表达式')}</span>
    <input
      class="input font-mono"
      type="text"
      value={current}
      placeholder={$t('如 0 0 9 * * *')}
      {disabled}
      data-testid="cron-expression"
      onchange={onRawChange}
    />
  </label>

  {#if summary}
    <p class="cron-summary" data-testid="cron-preview">{$t('执行时间')}：{summary}</p>
  {:else}
    <p class="cron-warning" role="alert" data-testid="cron-warning">
      {error || $t('Cron 段数不足，需要 6 段：秒 分 时 日 月 周')}
    </p>
  {/if}
</div>

<style>
  .cron-editor {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .cron-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .cron-preset {
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--bg);
    padding: 2px 9px;
    font-size: 11px;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .cron-preset:hover:not(:disabled) {
    border-color: var(--primary);
    color: var(--primary);
  }  .cron-preset-active {
    border-color: var(--primary);
    background: var(--primary-weak);
    color: var(--primary-text, var(--primary));
  }
  .cron-preset:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
  .cron-segments {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 6px;
  }
  .cron-segment,
  .cron-raw {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .cron-segment-label {
    font-size: 11px;
    color: var(--text-secondary);
  }
  .cron-segment-input {
    min-height: 32px;
    padding: 4px 6px;
    font-size: 12px;
  }
  .cron-summary {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }
  .cron-warning {
    margin: 0;
    font-size: 12px;
    color: var(--warning, #b45309);
  }
  @media (max-width: 640px) {
    .cron-segments {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
