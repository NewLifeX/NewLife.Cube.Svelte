<script lang="ts">
  import type { DataField } from '@newlifex/cube';
  import type { ColumnPrefs } from '$lib/utils/prefs';

  interface Props {
    fields: DataField[];
    prefs: ColumnPrefs;
    onChange: (prefs: ColumnPrefs) => void;
  }

  let { fields, prefs, onChange }: Props = $props();

  let open = $state(false);
  let names = $state<string[]>([]);
  let hidden = $state<Set<string>>(new Set());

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
  }

  $effect(() => {
    void fields;
    void prefs;
    sync();
  });

  const orderedFields = $derived.by(() => {
    const byName = new Map(fields.map((field) => [field.name, field]));
    return names.map((name) => byName.get(name)).filter((field): field is DataField => !!field);
  });

  function publish(order: string[], hiddenSet: Set<string>) {
    onChange({
      order,
      hidden: order.filter((name) => hiddenSet.has(name.toLowerCase())),
    });
  }

  function toggle(name: string, event: Event) {
    const checked = (event.currentTarget as HTMLInputElement).checked;
    const next = new Set(hidden);
    if (checked) next.delete(name.toLowerCase());
    else next.add(name.toLowerCase());
    hidden = next;
    publish(names, next);
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= names.length) return;
    const next = [...names];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    names = next;
    publish(next, hidden);
  }

  function reset() {
    const order = fields.map((field) => field.name);
    const defaultHidden = new Set(fields.filter((field) => field.visible === false).map((field) => field.name.toLowerCase()));
    names = order;
    hidden = defaultHidden;
    publish(order, defaultHidden);
  }

  function label(field: DataField): string {
    return field.header || field.displayName || field.name;
  }
</script>

<div class="relative">
  <button type="button" class="btn btn-outline btn-sm" onclick={() => (open = !open)} data-testid="column-setting-trigger">列设置</button>
  {#if open}
    <button type="button" class="fixed inset-0 z-30 cursor-default" aria-label="关闭列设置" onclick={() => (open = false)}></button>
    <div class="absolute left-0 top-full z-40 mt-1 w-64 rounded-md border p-3 shadow-lg" style="background: var(--bg); border-color: var(--border)" data-testid="column-setting-panel">
      <div class="mb-2 flex items-center justify-between text-xs" style="color: var(--text-secondary)">
        <span>显示列与顺序</span>
        <button type="button" class="underline" onclick={reset}>恢复默认</button>
      </div>
      <div class="max-h-72 overflow-y-auto">
        {#each orderedFields as field, index}
          <div class="flex items-center justify-between gap-2 py-1">
            <label class="flex flex-1 items-center gap-2 text-sm">
              <input type="checkbox" checked={!hidden.has(field.name.toLowerCase())} onchange={(e) => toggle(field.name, e)} />
              <span class="truncate">{label(field)}</span>
            </label>
            <div class="flex gap-0.5">
              <button type="button" class="rounded px-1 text-xs hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800" disabled={index === 0} aria-label="上移" onclick={() => move(index, -1)}>↑</button>
              <button type="button" class="rounded px-1 text-xs hover:bg-gray-100 disabled:opacity-30 dark:hover:bg-gray-800" disabled={index === orderedFields.length - 1} aria-label="下移" onclick={() => move(index, 1)}>↓</button>
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
