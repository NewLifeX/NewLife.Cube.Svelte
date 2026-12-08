<script lang="ts">
  /**
   * 字段渲染组件（Svelte 皮肤）
   *
   * 控件类型一律由共享规则引擎 `resolveWidget` 决定，本组件只负责把它们映射到原生控件：
   * 与 Vue/React/Angular 皮肤同一套 ItemType 口径（密码/颜色/时长/地区/映射下拉/多选/日期…）。
   * 额外覆盖 LOV、图标、Markdown/HTML/Json 预览、图片与附件上传下载。
   */
  import { onMount } from 'svelte';
  import type { AreaOption, DataField, TimeSpanParts, TimeSpanUnit } from '@newlifex/cube';
  import { createAreaCascade, joinTimeSpan, resolveWidget, splitTimeSpan, timeSpanUnitOfDescription } from '@newlifex/cube';
  import { getApi } from '#lib/api.ts';
  import { formatFieldValue } from '#lib/utils/format.ts';
  import { loadLookupOptions, type LookupOption } from '#lib/utils/lookup.ts';
  import { renderAiMarkdown } from '#lib/utils/aiMarkdown.ts';
  import { sanitizeHtml } from '#lib/utils/sanitize.ts';
  import { checkUpload, fileExtension } from '#lib/utils/upload.ts';
  import Icon from '#lib/components/Icon.svelte';
  import CronEditor from '#lib/components/CronEditor.svelte';
  import { t } from '#lib/utils/i18n.ts';

  interface Props {
    field: DataField;
    value: any;
    onchange?: (v: any) => void;
    /** 附件上传的实体路径（如 /Admin/User）；为空时禁用上传 */
    uploadType?: string;
    /** 附件归属记录主键，0 表示新增 */
    recordId?: number;
    disabled?: boolean;
  }

  let { field, value = $bindable(), onchange, uploadType = '', recordId = 0, disabled = false }: Props = $props();

  const mapping = $derived(resolveWidget(field));
  const wt = $derived(mapping.widget);
  const label = $derived(field.displayName || field.name);
  const readOnlyField = $derived(!!field.readOnly || disabled);
  /** SPA-34r：`itemType=cron` 用专用编辑器，不受共享包控件映射限制 */
  const isCron = $derived((field.itemType ?? '').trim().toLowerCase() === 'cron');

  const isSelect = $derived(['select', 'lov', 'lovMulti', 'mapSelect'].includes(wt));
  const isMulti = $derived(wt === 'lovMulti' || !!mapping.props?.multiple);
  const isTextarea = $derived(['textarea', 'html', 'markdown', 'code', 'json'].includes(wt));

  // ── LOV 选项 ──
  let lovOptions = $state<LookupOption[]>([]);
  let lovLoading = $state(false);

  onMount(() => {
    if ((wt === 'lov' || wt === 'lovMulti') && !field.dataSource && field.lovCode) {
      lovLoading = true;
      void loadLookupOptions(field.lovCode).then((options) => {
        lovOptions = options;
        lovLoading = false;
      });
    }
  });

  const options = $derived.by(() => {
    const ds = (mapping.props?.dataSource ?? field.dataSource) as Record<string, string> | undefined;
    if (ds && Object.keys(ds).length) return Object.entries(ds).map(([v, l]) => ({ value: v, label: l }));
    return lovOptions;
  });

  const inputType = $derived(
    wt === 'password' ? 'password' : wt === 'email' ? 'email' : wt === 'phone' ? 'tel' : wt === 'url' ? 'url' : 'text',
  );

  const nativeDateType = $derived(wt === 'datetime' ? 'datetime-local' : wt === 'time' ? 'time' : 'date');

  function emit(v: any) {
    value = v;
    onchange?.(v);
  }

  /** 多选值归一：数组 / 逗号串 / JSON 串 */
  function toMultiArray(v: any): string[] {
    if (v == null || v === '') return [];
    if (Array.isArray(v)) return v.map(String);
    const text = String(v).trim();
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      /* 非 JSON，按逗号串处理 */
    }
    return text.split(',').filter(Boolean);
  }

  const multiValue = $derived(toMultiArray(value));

  function onMultiChange(event: Event) {
    const select = event.currentTarget as HTMLSelectElement;
    const picked = Array.from(select.selectedOptions).map((o) => o.value);
    emit(picked.join(','));
  }

  /** 只读展示：按字段原始类型格式化，而不是显示原始值 */
  const readonlyText = $derived.by(() => {
    if (value === null || value === undefined || value === '') return '';
    const plain: DataField = { ...field, readOnly: false, primaryKey: false };
    return formatFieldValue(plain, value);
  });

  // ── 时长 ──
  const spanUnit: TimeSpanUnit = $derived(
    (mapping.props?.unit as TimeSpanUnit) ?? timeSpanUnitOfDescription(field.description),
  );
  let spanParts = $state<TimeSpanParts>(splitTimeSpan(value, spanUnit));

  $effect(() => {
    spanParts = splitTimeSpan(value, spanUnit);
  });

  const spanPartsList = $derived([
    { key: 'hours' as const, value: spanParts.hours, max: undefined, step: 1, placeholder: $t('时') },
    { key: 'minutes' as const, value: spanParts.minutes, max: 59, step: 1, placeholder: $t('分') },
    {
      key: 'seconds' as const,
      value: spanParts.seconds,
      max: 59,
      step: spanUnit === 'milliseconds' ? 0.001 : 1,
      placeholder: $t('秒'),
    },
  ]);

  function onSpanChange(key: keyof TimeSpanParts, event: Event) {
    const next = { ...spanParts, [key]: Number((event.currentTarget as HTMLInputElement).value || 0) };
    spanParts = next;
    emit(joinTimeSpan(next, spanUnit));
  }

  // ── 地区级联 ──
  let areaOptions = $state<AreaOption[][]>([]);
  let areaPath = $state<number[]>([]);
  let areaCascade: ReturnType<typeof createAreaCascade> | null = null;

  function applyArea(state: { options: AreaOption[][]; path: number[] }) {
    areaOptions = state.options;
    areaPath = state.path;
  }

  async function initArea(initial: any) {
    areaCascade ??= createAreaCascade(getApi().area, Number(mapping.props?.areaLevel ?? 3) || 3);
    const n = Number(initial ?? 0);
    applyArea(await areaCascade.init(Number.isFinite(n) ? n : 0));
  }

  async function onAreaChange(level: number, event: Event) {
    if (!areaCascade) return;
    const raw = (event.currentTarget as HTMLSelectElement).value;
    const state = await areaCascade.selectLevel(level, raw === '' ? null : Number(raw));
    applyArea(state);
    emit(state.value ?? '');
  }

  $effect(() => {
    if (wt !== 'area') return;
    // 编辑详情异步回填后重新初始化级联
    void initArea(value);
  });

  // ── Markdown / HTML / Json ──
  let preview = $state(false);
  let jsonError = $state('');

  function formatJson() {
    try {
      const parsed = JSON.parse(String(value ?? ''));
      emit(JSON.stringify(parsed, null, 2));
      jsonError = '';
    } catch (error) {
      jsonError = error instanceof Error ? error.message : $t('校验未通过');
    }
  }

  function compactJson() {
    try {
      const parsed = JSON.parse(String(value ?? ''));
      emit(JSON.stringify(parsed));
      jsonError = '';
    } catch (error) {
      jsonError = error instanceof Error ? error.message : $t('校验未通过');
    }
  }

  function validateJson() {
    if (value === null || value === undefined || String(value).trim() === '') {
      jsonError = '';
      return;
    }
    try {
      JSON.parse(String(value));
      jsonError = '';
    } catch {
      jsonError = $t('JSON 格式不正确');
    }
  }

  // ── 上传 ──
  let fileInput: HTMLInputElement | null = null;
  let uploading = $state(false);
  let uploadError = $state('');

  function chooseFile() {
    fileInput?.click();
  }

  async function onFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const kind = wt === 'image' ? 'image' : 'attachment';
    const check = checkUpload(file, kind);
    if (!check.ok) {
      uploadError = check.message;
      return;
    }
    if (!uploadType) {
      uploadError = $t('当前页面未提供上传入口，请填写文件地址');
      return;
    }
    uploading = true;
    uploadError = '';
    try {
      const res = await getApi().page.uploadFile(uploadType, file, { id: recordId || 0, title: label });
      const data = (res?.data ?? {}) as Record<string, unknown>;
      const path = String(data.filePath ?? data.path ?? data.url ?? '');
      if (path) emit(path);
      else uploadError = res?.message || $t('上传失败');
    } catch (error) {
      uploadError = error instanceof Error ? error.message : $t('上传失败');
    } finally {
      uploading = false;
    }
  }

  const iconNames = [
    'home', 'user', 'users', 'setting', 'table', 'file', 'chart', 'bell', 'shield', 'book',
    'cart', 'database', 'star', 'clock', 'globe', 'monitor', 'tree', 'link', 'circle',
  ];
</script>

{#if readOnlyField || wt === 'readonly'}
  <span class="readonly-value" data-testid="field-readonly-{field.name}">{readonlyText || '-'}</span>
{:else if isCron}
  <CronEditor bind:value />
{:else if wt === 'area'}
  <div class="flex flex-col gap-1">
    {#each areaOptions as levelOptions, level (level)}
      <select class="input" value={areaPath[level] ?? ''} onchange={(e) => onAreaChange(level, e)}>
        <option value="">{level === 0 ? $t('请选择省份') : $t('请选择下级')}</option>
        {#each levelOptions as opt (opt.id)}
          <option value={opt.id}>{opt.name}</option>
        {/each}
      </select>
    {/each}
  </div>
{:else if wt === 'timeSpan'}
  <div class="flex gap-1">
    {#each spanPartsList as part (part.key)}
      <input
        type="number"
        class="input"
        min="0"
        max={part.max}
        step={part.step}
        value={part.value}
        placeholder={part.placeholder}
        oninput={(e) => onSpanChange(part.key, e)}
      />
    {/each}
  </div>
{:else if wt === 'switch'}
  <label class="relative inline-flex cursor-pointer items-center">
    <input type="checkbox" checked={!!value} onchange={(e) => emit(e.currentTarget.checked)} class="peer sr-only" />
    <div class="peer h-5 w-10 rounded-full bg-gray-300 after:absolute after:left-[2px] after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-indigo-500 peer-checked:after:translate-x-5"></div>
  </label>
{:else if isSelect && isMulti}
  <div class="lov-multi">
    {#if lovLoading}
      <span class="text-xs" style="color: var(--text-secondary)">{$t('加载中…')}</span>
    {/if}
    <select class="input" multiple size={Math.min(6, Math.max(2, options.length))} value={multiValue} onchange={onMultiChange}>
      {#each options as opt (opt.value)}
        <option value={opt.value} selected={multiValue.includes(opt.value)}>{opt.label}</option>
      {/each}
    </select>
    {#if options.length === 0 && !lovLoading}
      <input class="input mt-1" type="text" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={$t('多个值用英文逗号分隔')} />
    {/if}
  </div>
{:else if isSelect}
  <select class="input" value={value === null || value === undefined ? '' : String(value)} onchange={(e) => emit(e.currentTarget.value)}>
    <option value="">{$t('请选择')}{label}</option>
    {#each options as opt (opt.value)}
      <option value={opt.value}>{opt.label}</option>
    {/each}
  </select>
  {#if options.length === 0 && (wt === 'lov' || wt === 'lovMulti')}
    <input class="input mt-1" type="text" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={`${$t('请输入')}${label}`} />
  {/if}
{:else if wt === 'number' || wt === 'mapInput'}
  <input
    type="number"
    step={wt === 'number' && field.scale ? 10 ** -(field.scale ?? 0) : 1}
    class="input"
    value={value ?? ''}
    oninput={(e) => emit(Number(e.currentTarget.value))}
    placeholder={`${$t('请输入')}${label}`} />
{:else if wt === 'date' || wt === 'datetime' || wt === 'time'}
  <input type={nativeDateType} class="input" value={value ?? ''} onchange={(e) => emit(e.currentTarget.value)} />
{:else if wt === 'markdown'}
  <div class="editor">
    <div class="editor-bar">
      <button type="button" class="editor-tab" class:editor-tab-active={!preview} onclick={() => (preview = false)}>{$t('编辑')}</button>
      <button type="button" class="editor-tab" class:editor-tab-active={preview} onclick={() => (preview = true)}>{$t('预览')}</button>
    </div>
    {#if preview}
      <div class="markdown-body">{@html renderAiMarkdown(String(value ?? ''))}</div>
    {:else}
      <textarea class="input min-h-[160px] font-mono" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={$t('支持 Markdown')}></textarea>
    {/if}
  </div>
{:else if wt === 'html'}
  <div class="editor">
    <div class="editor-bar">
      <button type="button" class="editor-tab" class:editor-tab-active={!preview} onclick={() => (preview = false)}>{$t('编辑')}</button>
      <button type="button" class="editor-tab" class:editor-tab-active={preview} onclick={() => (preview = true)}>{$t('预览')}</button>
    </div>
    {#if preview}
      <div class="markdown-body">{@html sanitizeHtml(value)}</div>
    {:else}
      <textarea class="input min-h-[160px] font-mono" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={$t('支持 HTML')}></textarea>
    {/if}
  </div>
{:else if wt === 'json'}
  <div>
    <textarea class="input min-h-[140px] font-mono" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} onblur={validateJson} placeholder={'{ "key": "value" }'}></textarea>
    <div class="mt-1 flex items-center justify-between gap-2">
      <span class="text-[11px] {jsonError ? 'text-red-600' : ''}" style={jsonError ? '' : 'color: var(--text-secondary)'}>
        {jsonError || $t('JSON 文本')}
      </span>
      <button type="button" class="text-[11px] underline" onclick={formatJson}>{$t('格式化')}</button>
      <button type="button" class="text-[11px] underline" onclick={compactJson}>{$t('压缩')}</button>
    </div>
  </div>
{:else if isTextarea}
  <textarea class="input min-h-[80px]" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={`${$t('请输入')}${label}`}></textarea>
{:else if wt === 'color'}
  <div class="flex items-center gap-2">
    <input type="color" value={value || '#000000'} oninput={(e) => emit(e.currentTarget.value)} class="h-8 w-10" />
    <input type="text" class="input" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={$t('请输入颜色值，如 #4f46e5')} />
  </div>
{:else if wt === 'icon'}
  <div>
    <div class="flex items-center gap-2">
      <span class="icon-preview"><Icon name={String(value || 'circle')} class="h-4 w-4" /></span>
      <input type="text" class="input" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={$t('图标名，如 HomeFilled')} />
    </div>
    <div class="icon-grid">
      {#each iconNames as name (name)}
        <button type="button" class="icon-cell" class:icon-cell-active={value === name} title={name} aria-label={name} onclick={() => emit(name)}>
          <Icon name={name} class="h-4 w-4" />
        </button>
      {/each}
    </div>
  </div>
{:else if wt === 'image'}
  <div class="upload-field">
    <div class="flex items-center gap-2">
      {#if value}
        <img src={value} alt="" class="h-12 w-12 rounded border object-cover" style="border-color: var(--border)" />
      {/if}
      <input type="text" class="input" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={$t('图片地址')} />
    </div>
    <div class="mt-1 flex flex-wrap items-center gap-2">
      {#if uploadType}
        <button type="button" class="btn btn-outline btn-sm" disabled={uploading} onclick={chooseFile}>
          {uploading ? $t('上传') + '...' : $t('上传')}
        </button>
      {/if}
      {#if value}
        <button type="button" class="text-[11px] text-red-600 underline" onclick={() => emit('')}>{$t('移除')}</button>
      {/if}
      <span class="text-[11px]" style="color: var(--text-secondary)">png/jpg/gif/webp，≤5MB</span>
    </div>
    {#if uploadError}<p class="mt-1 text-[11px] text-red-600">{uploadError}</p>{/if}
  </div>
{:else if wt === 'file'}
  <div class="upload-field">
    <div class="flex items-center gap-2">
      <input type="text" class="input" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={$t('附件地址')} />
      {#if value}
        <a class="whitespace-nowrap text-xs underline" style="color: var(--primary)" href={value} target="_blank" rel="noopener noreferrer" download>
          {$t('下载')}
        </a>
      {/if}
    </div>
    <div class="mt-1 flex flex-wrap items-center gap-2">
      {#if uploadType}
        <button type="button" class="btn btn-outline btn-sm" disabled={uploading} onclick={chooseFile}>
          {uploading ? $t('上传') + '...' : $t('选择文件')}
        </button>
      {/if}
      {#if value}
        <button type="button" class="text-[11px] text-red-600 underline" onclick={() => emit('')}>{$t('移除')}</button>
      {/if}
      <span class="text-[11px]" style="color: var(--text-secondary)">{fileExtension(String(value || '')) || $t('任意附件')} · ≤20MB</span>
    </div>
    {#if uploadError}<p class="mt-1 text-[11px] text-red-600">{uploadError}</p>{/if}
  </div>
{:else if wt === 'link'}
  <span class="text-sm">{#if value}<a class="underline" style="color: var(--primary)" href={value} target="_blank" rel="noopener noreferrer">{value}</a>{:else}-{/if}</span>
{:else}
  <input type={inputType} class="input" value={value ?? ''} oninput={(e) => emit(e.currentTarget.value)} placeholder={`${$t('请输入')}${label}`} />
{/if}

<input bind:this={fileInput} type="file" class="hidden" accept={wt === 'image' ? 'image/png,image/jpeg,image/gif,image/webp' : undefined} onchange={onFile} />

<style>
  .readonly-value {
    display: block;
    min-height: 34px;
    border-radius: 6px;
    background: var(--bg-secondary);
    padding: 7px 10px;
    color: var(--text-secondary);
    font-size: 13px;
    word-break: break-all;
  }
  .editor {
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
  }
  .editor-bar {
    display: flex;
    gap: 2px;
    border-bottom: 1px solid var(--border);
    background: var(--bg-secondary);
    padding: 3px;
  }
  .editor-tab {
    border-radius: 4px;
    padding: 3px 10px;
    font-size: 11px;
    color: var(--text-secondary);
  }
  .editor-tab-active {
    background: var(--bg);
    color: var(--text);
    box-shadow: var(--shadow-card);
  }
  .editor textarea {
    border: 0;
    border-radius: 0;
  }
  .markdown-body {
    max-height: 320px;
    overflow: auto;
    padding: 10px 12px;
    font-size: 13px;
    line-height: 1.7;
  }
  .markdown-body :global(pre) {
    background: var(--bg-secondary);
    border-radius: 6px;
    padding: 8px;
    overflow-x: auto;
    font-size: 12px;
  }
  .markdown-body :global(code) {
    font-family: ui-monospace, Consolas, monospace;
  }
  .markdown-body :global(img) {
    max-width: 100%;
  }
  .icon-preview {
    display: inline-grid;
    height: 32px;
    width: 32px;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--text-secondary);
  }
  .icon-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
  }
  .icon-cell {
    display: grid;
    height: 26px;
    width: 26px;
    place-items: center;
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--text-secondary);
  }
  .icon-cell:hover,
  .icon-cell-active {
    border-color: var(--primary);
    color: var(--primary);
    background: var(--primary-weak);
  }
  .lov-multi {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
</style>