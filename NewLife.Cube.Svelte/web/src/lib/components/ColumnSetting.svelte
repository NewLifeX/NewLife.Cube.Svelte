<script lang="ts">
  /**
   * 列设置抽屉：显隐、顺序、固定列与恢复默认。
   *
   * 偏好由父组件写入 localStorage；本组件只维护编辑态并即时回调。
   */
  import type { DataField } from '@newlifex/cube';
  import type { ColumnPrefs } from '#lib/utils/prefs.ts';
  import { t } from '#lib/utils/i18n.ts';

  interface Props {
    fields: DataField[];
    prefs: ColumnPrefs;
    onChange: (prefs: ColumnPrefs) => void;
  }

  let { fields, prefs, onChange }: Props = $props();

  let open = $state(false);
  let keyword = $state('');
  let names = $state<string[]>([]);
  let hidden = $state<Set<string>>(new Set());
  let fixed = $state<Record<string, 'left' | 'right'>>({});

  function sync() {
    const order = prefs.order?.length ? prefs.order : fields.map((field) => field.name);
    const byName = new Map(fields.map((field) => [field.name.toLowerCase(), field]));
    const ordered: string[] = [];
    for (const name of order) {
      const field = byName.get(name.toLowerCase());
      if (field && !ordered.includes(field.name)) ordered.push(field.name);
    }
    for (const field of fields) {
      if (!ordered.includes(field.name)) ordered.push(field.name);
    }
    names = ordered;

    const nextHidden = new Set((prefs.hidden ?? []).map((name) => name.toLowerCase()));
    for (const field of fields) {
      // 元数据默认不可见的列保持隐藏，除非用户显式打开
      if (field.visible === false && !(prefs.order ?? []).length) nextHidden.add(field.name.toLowerCase());
    }
    hidden = nextHidden;

    const nextFixed: Record<string, 'left' | 'right'> = {};
    for (const field of fields) {
      const value = prefs.fixed?.[field.name.toLowerCase()] ?? field.fixed;
      if (value === 'left' || value === 'right') nextFixed[field.name] = value;
    }
    fixed = nextFixed;
  }

  $effect(() => {
    void fields;
    void prefs;
    sync();
  });

  const orderedFields = $derived.by(() => {
    const byName = new Map(fields.map((field) => [field.name, field]));
    const text = keyword.trim().toLowerCase();
    return names
      .map((name) => byName.get(name))
      .filter((field): field is DataField => !!field)
      .filter((field) => !text || label(field).toLowerCase().includes(text) || field.name.toLowerCase().includes(text));
  });

  const visibleCount = $derived(names.length - hidden.size);

  function publish(order: string[], hiddenSet: Set<string>, fixedMap: Record<string, 'left' | 'right'>) {
    const nextFixed: Record<string, 'left' | 'right'> = {};
    for (const [name, value] of Object.entries(fixedMap)) {
      if (value === 'left' || value === 'right') nextFixed[name] = value;
    }
    onChange({
      order,
      hidden: order.filter((name) => hiddenSet.has(name.toLowerCase())),
      ...(Object.keys(nextFixed).length ? { fixed: nextFixed } : {}),
    });
  }

  function toggle(name: string, event: Event) {
    const checked = (event.currentTarget as HTMLInputElement).checked;
    const next = new Set(hidden);
    if (checked) next.delete(name.toLowerCase());
    else next.add(name.toLowerCase());
    hidden = next;
    publish(names, next, fixed);
  }

  function move(name: string, delta: number) {
    const index = names.indexOf(name);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= names.length) return;
    const next = [...names];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    names = next;
    publish(next, hidden, fixed);
  }

  function pin(name: string, value: string) {
    const next = { ...fixed };
    if (value === 'left' || value === 'right') next[name] = value;
    else delete next[name];
    fixed = next;
    publish(names, hidden, next);
  }

  function reset() {
    const order = fields.map((field) => field.name);
    const defaultHidden = new Set(fields.filter((field) => field.visible === false).map((field) => field.name.toLowerCase()));
    const defaultFixed: Record<string, 'left' | 'right'> = {};
    for (const field of fields) {
      if (field.fixed === 'left' || field.fixed === 'right') defaultFixed[field.name] = field.fixed;
    }
    names = order;
    hidden = defaultHidden;
    fixed = defaultFixed;
    publish(order, defaultHidden, defaultFixed);
  }

  function label(field: DataField): string {
    return field.header || field.displayName || field.name;
  }
</script>

<button type="button" class="btn btn-outline btn-sm" onclick={() => (open = true)} data-testid="column-setting-trigger">{$t('列设置')}</button>

{#if open}
  <div class="fixed inset-0 z-[60] bg-black/35" role="presentation" onclick={() => (open = false)}></div>
  <aside class="column-drawer" role="dialog" aria-modal="true" aria-label={$t('列设置')} data-testid="column-setting-panel">
    <div class="drawer-head">
      <div>
        <h3 class="text-sm font-semibold">{$t('列设置')}</h3>
        <p class="text-[11px]" style="color: var(--text-secondary)">{$t('显示列与顺序')} · {visibleCount}/{names.length}</p>
      </div>
      <button type="button" class="text-lg leading-none opacity-60 hover:opacity-100" aria-label={$t('关闭')} onclick={() => (open = false)}>✕</button>
    </div>

    <div class="drawer-tools">
      <input class="input py-1.5 text-xs" placeholder={$t('搜索列')} bind:value={keyword} />
      <button type="button" class="btn btn-outline btn-sm whitespace-nowrap" onclick={reset}>{$t('恢复默认')}</button>
    </div>

    <div class="drawer-list">
      {#each orderedFields as field (field.name)}
        <div class="column-row" class:hidden-row={hidden.has(field.name.toLowerCase())}>
          <label class="flex min-w-0 flex-1 items-center gap-2">
            <input type="checkbox" checked={!hidden.has(field.name.toLowerCase())} onchange={(event) => toggle(field.name, event)} />
            <span class="min-w-0">
              <span class="block truncate text-xs font-medium">{label(field)}</span>
              <span class="block truncate text-[10px]" style="color: var(--text-secondary)">{field.name}{field.view ? ` · ${field.view}` : ''}</span>
            </span>
          </label>
          <div class="flex flex-none items-center gap-0.5">
            <button type="button" class="mini-btn" disabled={names.indexOf(field.name) <= 0} aria-label={$t('上移')} onclick={() => move(field.name, -1)}>↑</button>
            <button type="button" class="mini-btn" disabled={names.indexOf(field.name) >= names.length - 1} aria-label={$t('下移')} onclick={() => move(field.name, 1)}>↓</button>
            <select class="pin-select" value={fixed[field.name] ?? ''} aria-label={$t('固定列')} onchange={(event) => pin(field.name, (event.currentTarget as HTMLSelectElement).value)}>
              <option value="">{$t('不固定')}</option>
              <option value="left">{$t('左固定')}</option>
              <option value="right">{$t('右固定')}</option>
            </select>
          </div>
        </div>
      {/each}
      {#if orderedFields.length === 0}
        <p class="py-8 text-center text-xs" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
      {/if}
    </div>
  </aside>
{/if}

<style>
  .column-drawer {
    position: fixed;
    right: 0;
    top: 0;
    z-index: 70;
    display: flex;
    height: 100vh;
    width: 320px;
    max-width: 92vw;
    flex-direction: column;
    border-left: 1px solid var(--border);
    background: var(--bg);
    box-shadow: -12px 0 40px rgba(15, 23, 42, 0.2);
  }
  .drawer-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    border-bottom: 1px solid var(--border);
    padding: 14px 14px 10px;
  }
  .drawer-tools {
    display: flex;
    align-items: center;
    gap: 6px;
    border-bottom: 1px solid var(--border);
    padding: 8px 12px;
  }
  .drawer-list {
    flex: 1;
    overflow-y: auto;
    padding: 6px 8px 16px;
  }
  .column-row {
    display: flex;
    align-items: center;
    gap: 6px;
    border-radius: 6px;
    padding: 6px 6px;
  }
  .column-row:hover {
    background: var(--bg-secondary);
  }
  .hidden-row {
    opacity: 0.55;
  }
  .mini-btn {
    width: 20px;
    height: 22px;
    border-radius: 4px;
    font-size: 11px;
    color: var(--text-secondary);
  }
  .mini-btn:hover:not(:disabled) {
    background: var(--bg-secondary);
    color: var(--text);
  }
  .mini-btn:disabled {
    opacity: 0.3;
  }
  .pin-select {
    height: 22px;
    max-width: 76px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 10px;
    outline: none;
  }
</style>