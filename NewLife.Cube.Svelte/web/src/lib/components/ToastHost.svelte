<script lang="ts">
  import { onMount } from 'svelte';
  import { toasts, dismissToast, pushToast } from '#lib/stores/toast.ts';
  import { t } from '#lib/utils/i18n.ts';

  const styles: Record<string, string> = {
    success: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    error: 'border-red-300 bg-red-50 text-red-700',
    warning: 'border-amber-300 bg-amber-50 text-amber-700',
    info: 'border-sky-300 bg-sky-50 text-sky-700',
  };

  /** 同类提示 3 秒内只弹一次，避免并发请求刷屏 */
  const recent = new Map<string, number>();

  function notify(kind: 'warning' | 'error', key: string, text: string) {
    const now = Date.now();
    if (now - (recent.get(key) ?? 0) < 3000) return;
    recent.set(key, now);
    pushToast(kind, text, 4000);
  }

  function onRateLimited(event: Event) {
    const message = (event as CustomEvent<{ message?: string }>).detail?.message;
    notify('warning', 'rate-limited', message || $t('请求过于频繁，请稍后再试'));
  }

  function onForbidden(event: Event) {
    const message = (event as CustomEvent<{ message?: string }>).detail?.message;
    notify('error', 'forbidden', message || $t('没有访问权限'));
  }

  onMount(() => {
    window.addEventListener('cube:rate-limited', onRateLimited);
    window.addEventListener('cube:forbidden', onForbidden);
    return () => {
      window.removeEventListener('cube:rate-limited', onRateLimited);
      window.removeEventListener('cube:forbidden', onForbidden);
    };
  });
</script>

<div class="pointer-events-none fixed right-4 top-4 z-[4000] flex w-80 flex-col gap-2" aria-live="polite">
  {#each $toasts as item (item.id)}
    <div class="pointer-events-auto flex items-start gap-2 rounded-md border px-3 py-2 text-sm shadow-md {styles[item.kind] || styles.info}" role="status" data-testid="toast">
      <span class="flex-1">{item.text}</span>
      <button type="button" class="opacity-60 hover:opacity-100" aria-label={$t('关闭')} onclick={() => dismissToast(item.id)}>✕</button>
    </div>
  {/each}
</div>
