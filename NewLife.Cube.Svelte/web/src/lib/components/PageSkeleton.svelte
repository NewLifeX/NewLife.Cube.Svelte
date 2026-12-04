<script lang="ts">
  /**
   * 页面骨架屏：壳层未就绪与列表加载共用。
   */
  interface Props {
    rows?: number;
    cards?: boolean;
  }

  let { rows = 6, cards = false }: Props = $props();
</script>

<div class="skeleton-wrap" aria-busy="true" aria-live="polite">
  {#if cards}
    <div class="skeleton-cards">
      {#each Array(4) as _, index (index)}
        <div class="skeleton-block skeleton-card"></div>
      {/each}
    </div>
  {/if}
  <div class="skeleton-block skeleton-title"></div>
  <div class="skeleton-table">
    {#each Array(rows) as _, index (index)}
      <div class="skeleton-block skeleton-row" style="width: {index === 0 ? 100 : 92 - (index % 3) * 4}%"></div>
    {/each}
  </div>
</div>

<style>
  .skeleton-wrap {
    padding: 4px 0;
  }
  .skeleton-cards {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }
  .skeleton-card {
    height: 84px;
  }
  .skeleton-title {
    width: 220px;
    height: 24px;
    margin-bottom: 12px;
  }
  .skeleton-table {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .skeleton-row {
    height: 34px;
  }
  .skeleton-block {
    border-radius: 6px;
    background: linear-gradient(90deg, var(--bg-secondary) 25%, rgba(148, 163, 184, 0.18) 37%, var(--bg-secondary) 63%);
    background-size: 400% 100%;
    animation: skeleton-shimmer 1.4s ease infinite;
  }
  @keyframes skeleton-shimmer {
    0% {
      background-position: 100% 50%;
    }
    100% {
      background-position: 0 50%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .skeleton-block {
      animation: none;
    }
  }
</style>
