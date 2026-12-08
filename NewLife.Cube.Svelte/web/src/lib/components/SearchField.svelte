<script lang="ts">
  /**
   * 搜索控件：按共享包判定顺序渲染布尔 / 枚举 / 数据源 / 多选 / 用户 / 日期区间 / 数值区间 / 地区 / LOV。
   *
   * 有 `dataSource` 的字段一律下拉；数值区间仅在无数据源且存在成对结束字段时出现。
   */
  import { onMount } from 'svelte';
  import type { AreaOption, DataField } from '@newlifex/cube';
  import { createAreaCascade, resolveWidget } from '@newlifex/cube';
  import { getApi } from '#lib/api.ts';
  import UserSearchSelect from '#lib/components/UserSearchSelect.svelte';
  import MapSelect from '#lib/components/MapSelect.svelte';
  import { t } from '#lib/utils/i18n.ts';
  import { hasDataSource, resolveSearchControl, toSearchArray } from '#lib/utils/search.ts';

  interface Props {
    field: DataField;
    fields: DataField[];
    model: Record<string, any>;
    onEnter?: () => void;
  }

  let { field, fields, model, onEnter }: Props = $props();

  const descriptor = $derived(resolveSearchControl(field, fields));
  const widget = $derived(resolveWidget(field).widget);
  const label = $derived(field.displayName || field.name);
  const dataSource = $derived((field.dataSource ?? {}) as Record<string, string>);
  const dsOptions = $derived(Object.entries(dataSource).map(([value, text]) => ({ value, label: text })));

  // ── LOV 选项（/Cube/Lookup） ──
  const lookupCache = new Map<string, { value: string; label: string }[]>();
  let lovOptions = $state<{ value: string; label: string }[]>([]);
  let lovLoading = $state(false);

  function toOptions(rows: Record<string, unknown>[] | undefined): { value: string; label: string }[] {
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => ({
      value: String(row.Value ?? row.value ?? ''),
      label: String(row.Label ?? row.label ?? row.Value ?? ''),
    }));
  }

  async function loadLov() {
    const code = field.lovCode;
    if (!code) return;
    const cached = lookupCache.get(code);
    if (cached) {
      lovOptions = cached;
      return;
    }
    lovLoading = true;
    try {
      const res = await getApi().page.lookup(code);
      const payload = (res?.data ?? {}) as Record<string, Record<string, unknown>[]>;
      const options = toOptions(payload[code]);
      lookupCache.set(code, options);
      lovOptions = options;
    } catch {
      lovOptions = [];
    } finally {
      lovLoading = false;
    }
  }

  onMount(() => {
    if (descriptor.control === 'lov' || descriptor.control === 'lovMulti') void loadLov();
  });

  const options = $derived.by(() => {
    if (descriptor.control === 'lov' || descriptor.control === 'lovMulti') return lovOptions.length ? lovOptions : dsOptions;
    return dsOptions;
  });

  // ── 多选 ──
  let multiOpen = $state(false);
  const selected = $derived(toSearchArray(model[field.name]));
  const selectedLabels = $derived(
    selected.map((value) => options.find((option) => option.value === value)?.label ?? value),
  );

  function toggleOption(value: string) {
    const next = selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value];
    model[field.name] = next;
  }

  function clearMulti() {
    model[field.name] = [];
    multiOpen = false;
  }

  // ── 地区级联 ──
  const areaLevel = $derived(Number(resolveWidget(field).props?.areaLevel ?? 3) || 3);
  let areaOptions = $state<AreaOption[][]>([]);
  let areaPath = $state<number[]>([]);
  let areaCascade: ReturnType<typeof createAreaCascade> | null = null;

  async function initArea(initial: unknown) {
    areaCascade ??= createAreaCascade(getApi().area, areaLevel);
    const value = Number(initial ?? 0);
    const state = await areaCascade.init(Number.isFinite(value) ? value : 0);
    areaOptions = state.options;
    areaPath = state.path;
  }

  async function onAreaChange(level: number, event: Event) {
    if (!areaCascade) return;
    const raw = (event.currentTarget as HTMLSelectElement).value;
    const state = await areaCascade.selectLevel(level, raw === '' ? null : Number(raw));
    areaOptions = state.options;
    areaPath = state.path;
    model[field.name] = state.value ?? '';
  }

  $effect(() => {
    if (descriptor.control !== 'area') return;
    // 外部重置或详情回填时重新初始化级联；用户选择后 value 同步，重算结果一致
    void initArea(model[field.name]);
  });

  function enterKey(event: KeyboardEvent) {
    if (event.key === 'Enter') onEnter?.();
  }

  const dateInputType = $derived(widget === 'datetime' ? 'datetime-local' : 'date');
</script>

<div class="search-field" class:search-field-keyword={descriptor.control === 'keyword'}>
  {#if descriptor.control !== 'keyword'}
    <label class="search-label" for="search-{field.name}">{$t(label)}</label>
  {/if}

  {#if descriptor.control === 'bool'}
    <select id="search-{field.name}" class="input search-input" bind:value={model[field.name]} data-testid="search-{field.name}">
      <option value="">{$t('全部')}</option>
      <option value="true">{$t('是')}</option>
      <option value="false">{$t('否')}</option>
    </select>
  {:else if descriptor.control === 'select' || descriptor.control === 'lov'}
    <select
      id="search-{field.name}"
      class="input search-input"
      bind:value={model[field.name]}
      data-testid="search-{field.name}"
      disabled={lovLoading}
    >
      <option value="">{$t('全部')}</option>
      {#each options as option (option.value)}
        <option value={option.value}>{option.label}</option>
      {/each}
    </select>
  {:else if descriptor.control === 'multi' || descriptor.control === 'lovMulti'}
    <div class="multi-wrap">
      <button type="button" class="multi" onclick={() => (multiOpen = !multiOpen)} data-testid="search-{field.name}">
        {#if selectedLabels.length === 0}
          <span class="multi-placeholder">{$t('全部')}</span>
        {:else}
          {#each selectedLabels.slice(0, 2) as text, index (index)}
            <span class="multi-chip">{text}</span>
          {/each}
          {#if selectedLabels.length > 2}
            <span class="multi-count">+{selectedLabels.length - 2}</span>
          {/if}
        {/if}
        <svg class="ml-auto h-3.5 w-3.5 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>
      </button>
      {#if multiOpen}
        <button type="button" class="fixed inset-0 z-30 cursor-default" aria-label={$t('关闭')} onclick={() => (multiOpen = false)}></button>
        <div class="multi-pop">
          <div class="multi-actions">
            <span>{$t('请选择')}{label}</span>
            <button type="button" class="underline" onclick={clearMulti}>{$t('重置')}</button>
          </div>
          <div class="multi-list">
            {#each options as option (option.value)}
              <label class="multi-option">
                <input type="checkbox" checked={selected.includes(option.value)} onchange={() => toggleOption(option.value)} />
                <span class="truncate">{option.label}</span>
              </label>
            {/each}
            {#if options.length === 0}
              <p class="px-2 py-3 text-xs" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  {:else if descriptor.control === 'dateRange'}
    <div class="range-row">
      <input id="search-{field.name}" class="input search-input" type={dateInputType} bind:value={model[field.name]} onkeydown={enterKey} data-testid="search-{field.name}" />
      <span class="range-sep">~</span>
      <input class="input search-input" type={dateInputType} bind:value={model[descriptor.end ?? '']} onkeydown={enterKey} data-testid="search-{descriptor.end}" />
    </div>
  {:else if descriptor.control === 'numberRange'}
    <div class="range-row">
      <input id="search-{field.name}" class="input search-input" type="number" bind:value={model[field.name]} onkeydown={enterKey} placeholder="{$t('请输入')}" data-testid="search-{field.name}" />
      <span class="range-sep">~</span>
      <input class="input search-input" type="number" bind:value={model[descriptor.end ?? '']} onkeydown={enterKey} placeholder="{$t('请输入')}" data-testid="search-{descriptor.end}" />
    </div>
  {:else if descriptor.control === 'user'}
    <UserSearchSelect
      id="search-{field.name}"
      bind:value={model[field.name]}
      placeholder={$t('请输入用户名')}
      testId="search-{field.name}"
    />
  {:else if descriptor.control === 'map'}
    <!-- SPA-20r：有关联表但行数超限，远程模糊检索后提交关联键 -->
    <MapSelect
      id="search-{field.name}"
      {field}
      bind:value={model[field.name]}
      placeholder={`${$t('请输入')}${$t(label)}`}
      testId="search-{field.name}"
    />
  {:else if descriptor.control === 'area'}
    <div class="area-row">
      {#each areaOptions as levelOptions, level (level)}
        <select class="input search-input" value={areaPath[level] ?? ''} onchange={(event) => onAreaChange(level, event)}>
          <option value="">{$t('请选择')}</option>
          {#each levelOptions as option (option.id)}
            <option value={option.id}>{option.name}</option>
          {/each}
        </select>
      {/each}
      {#if areaOptions.length === 0}
        <span class="text-xs" style="color: var(--text-secondary)">{$t('加载中…')}</span>
      {/if}
    </div>
  {:else if descriptor.control === 'date'}
    <input id="search-{field.name}" class="input search-input" type={dateInputType} bind:value={model[field.name]} onkeydown={enterKey} data-testid="search-{field.name}" />
  {:else if descriptor.control === 'number'}
    <input id="search-{field.name}" class="input search-input" type="number" bind:value={model[field.name]} onkeydown={enterKey} placeholder="{$t('请输入')}" data-testid="search-{field.name}" />
  {:else}
    <input
      id="search-{field.name}"
      class="input search-input"
      type="text"
      bind:value={model[field.name]}
      onkeydown={enterKey}
      placeholder={descriptor.control === 'keyword' ? $t('请输入关键字') : `${$t('请输入')}${label}`}
      data-testid={descriptor.control === 'keyword' ? 'search-keyword' : `search-${field.name}`}
    />
  {/if}
</div>

<style>
  .search-field {
    display: flex;
    min-width: 168px;
    flex: 1 1 168px;
    flex-direction: column;
    gap: 4px;
  }
  .search-field-keyword {
    min-width: 180px;
    max-width: 260px;
    flex: 1 1 220px;
  }
  .search-label {
    font-size: 11px;
    color: var(--text-secondary);
  }
  .search-input {
    min-height: 34px;
    padding: 6px 9px;
    font-size: 12px;
  }
  .range-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .range-sep {
    color: var(--text-secondary);
    font-size: 11px;
  }
  .area-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .multi-wrap {
    position: relative;
  }
  .multi {
    display: flex;
    min-height: 34px;
    width: 100%;
    align-items: center;
    gap: 4px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    padding: 4px 8px;
    font-size: 12px;
    cursor: pointer;
  }
  .multi-placeholder {
    color: var(--text-secondary);
  }
  .multi-chip {
    max-width: 92px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-radius: 4px;
    background: var(--primary-weak);
    color: var(--primary-text);
    padding: 1px 6px;
    font-size: 11px;
  }
  .multi-count {
    border-radius: 4px;
    background: var(--bg-secondary);
    padding: 1px 5px;
    font-size: 10px;
    color: var(--text-secondary);
  }
  .multi-pop {
    position: absolute;
    left: 0;
    top: 100%;
    z-index: 40;
    margin-top: 4px;
    width: 100%;
    min-width: 190px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18);
  }
  .multi-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border-bottom: 1px solid var(--border);
    padding: 6px 10px;
    font-size: 11px;
    color: var(--text-secondary);
  }
  .multi-list {
    max-height: 220px;
    overflow-y: auto;
    padding: 4px;
  }
  .multi-option {
    display: flex;
    align-items: center;
    gap: 6px;
    border-radius: 4px;
    padding: 5px 6px;
    font-size: 12px;
    cursor: pointer;
  }
  .multi-option:hover {
    background: var(--bg-secondary);
  }
</style>
