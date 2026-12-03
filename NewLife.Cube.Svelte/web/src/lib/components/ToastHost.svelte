<script lang="ts">
  import { toasts, dismissToast } from '$lib/stores/toast';

  const styles: Record<string, string> = {
    success: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    error: 'border-red-300 bg-red-50 text-red-700',
    warning: 'border-amber-300 bg-amber-50 text-amber-700',
    info: 'border-sky-300 bg-sky-50 text-sky-700',
  };
</script>

<div class="pointer-events-none fixed right-4 top-4 z-[4000] flex w-80 flex-col gap-2" aria-live="polite">
  {#each $toasts as item (item.id)}
    <div class="pointer-events-auto flex items-start gap-2 rounded-md border px-3 py-2 text-sm shadow-md {styles[item.kind] || styles.info}" role="status" data-testid="toast">
      <span class="flex-1">{item.text}</span>
      <button type="button" class="opacity-60 hover:opacity-100" aria-label="关闭" onclick={() => dismissToast(item.id)}>✕</button>
    </div>
  {/each}
</div>
