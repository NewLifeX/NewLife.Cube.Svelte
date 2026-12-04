<script lang="ts">
  import { page } from '$app/state';
  import StatePage from '#lib/components/StatePage.svelte';
  import { siteTitle } from '#lib/stores/app.ts';
  import { t } from '#lib/utils/i18n.ts';

  const status = $derived(Number(page.status) || 500);
  const traceId = $derived(
    (page.error as { traceId?: string } | null)?.traceId ||
      (typeof page.url.searchParams.get('traceId') === 'string' ? page.url.searchParams.get('traceId') || '' : ''),
  );
</script>

<svelte:head>
  <title>{$t('错误')} {status} - {$siteTitle}</title>
</svelte:head>

<StatePage status={status} message={page.error?.message || ''} {traceId} actionText={$t('重新加载')} onAction={() => window.location.reload()} />
