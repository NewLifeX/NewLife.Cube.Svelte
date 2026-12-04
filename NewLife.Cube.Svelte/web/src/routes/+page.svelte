<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import {
    appendMonitorPoint,
    buildMonitorChart,
    buildWorkbenchView,
    buildWidgetLayout,
    createWidgetLayoutLoader,
    createWorkbenchLoader,
    mergeWidgetsWithLayout,
    moveWidget,
    MONITOR_POLL_INTERVAL,
    type MonitorPoint,
    type WidgetLayoutMap,
    type WorkbenchData,
    type WorkbenchWidgetView,
  } from '@newlifex/cube';
  import { getApi } from '#lib/api.ts';
  import { siteConfig, siteTitle } from '#lib/stores/app.ts';
  import { displayName, user } from '#lib/stores/user.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { renderAiMarkdown } from '#lib/utils/aiMarkdown.ts';
  import { t } from '#lib/utils/i18n.ts';
  import Icon from '#lib/components/Icon.svelte';

  /** 个人信息卡行标签，顺序与共享视图模型一致 */
  const profileLabels = [$t('登录次数'), $t('最后登录'), $t('登录地址'), $t('注册时间')];

  /** 快捷入口图标：按目标路径猜语义图标，未知路径回退链接图标 */
  function quickIcon(url?: string): string {
    const text = (url ?? '').toLowerCase();
    if (text.includes('user')) return 'users';
    if (text.includes('role') || text.includes('permission')) return 'shield';
    if (text.includes('notify') || text.includes('message')) return 'bell';
    if (text.includes('file') || text.includes('upload')) return 'file';
    if (text.includes('lov') || text.includes('tag')) return 'book';
    if (text.includes('menu')) return 'tree';
    if (text.includes('audit') || text.includes('log')) return 'clock';
    if (text.includes('depart') || text.includes('dept') || text.includes('organ')) return 'users';
    if (text.includes('setting') || text.includes('config')) return 'setting';
    if (text.includes('database') || text.includes('db') || text.includes('xcode')) return 'database';
    if (text.includes('school') || text.includes('student')) return 'book';
    return 'link';
  }

  /** KPI 语义色 → 色值 */
  const KPI_COLORS: Record<string, string> = {
    blue: '#2563eb',
    green: '#16a34a',
    cyan: '#0891b2',
    orange: '#ea580c',
    red: '#dc2626',
    purple: '#7c3aed',
    grey: '#6b7280',
  };

  function kpiColor(color: string): string {
    return KPI_COLORS[color] ?? KPI_COLORS.blue;
  }

  const loader = createWorkbenchLoader(getApi());
  const layoutLoader = createWidgetLayoutLoader(getApi());

  let raw: WorkbenchData | null = null;
  let loading = false;
  let error = '';
  let monitorPoints: MonitorPoint[] = [];

  // --- 卡片布局：拖动排序 / 隐藏 / 持久化 ---
  let layout: WidgetLayoutMap = {};
  let visibleWidgets: WorkbenchWidgetView[] = [];
  let hiddenWidgets: WorkbenchWidgetView[] = [];
  let layoutEditing = false;
  let savingLayout = false;
  let layoutTip = '';
  let draggingName = '';
  let timer: ReturnType<typeof setInterval> | null = null;
  let polling = false;

  // --- AI 诊断 ---
  let diagnoseOpen = false;
  let diagnosing = false;
  let diagnoseText = '';
  let diagnoseError = '';
  let diagnoseAbort: AbortController | null = null;

  $: aiEnabled = $siteConfig?.features?.ai?.enabled === true && !!$user?.isSystemAdmin;

  async function runDiagnose() {
    if (diagnosing) return;
    diagnoseOpen = true;
    diagnosing = true;
    diagnoseText = '';
    diagnoseError = '';
    const controller = new AbortController();
    diagnoseAbort = controller;
    try {
      const token = getApi().tokenManager.getToken();
      const response = await fetch('/api/Admin/Index/AiDiagnose', {
        method: 'GET',
        credentials: 'include',
        headers: token ? { Authorization: token } : {},
        signal: controller.signal,
      });
      if (!response.ok) throw new Error($t('诊断请求失败（HTTP {0}）', response.status));
      if ((response.headers.get('content-type') ?? '').includes('application/json')) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || $t('诊断接口未返回流'));
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error($t('浏览器不支持流式响应'));
      const decoder = new TextDecoder();
      let buffer = '';
      let done = false;
      while (!done) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';
        for (const block of blocks) {
          const dataLine = block
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
            .join('');
          if (!dataLine) continue;
          try {
            const event = JSON.parse(dataLine) as { type?: string; content?: string };
            if (event.type === 'text' && event.content) diagnoseText += event.content;
            if (event.type === 'done') done = true;
          } catch {
            /* 忽略非 JSON 心跳 */
          }
        }
      }
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') diagnoseError = $t('已停止');
      else diagnoseError = error instanceof Error ? error.message : $t('诊断失败');
    } finally {
      diagnosing = false;
      diagnoseAbort = null;
    }
  }

  function stopDiagnose() {
    diagnoseAbort?.abort();
  }

  async function copyDiagnose() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(diagnoseText);
      toast.success($t('已复制诊断报告'));
    } catch {
      toast.error($t('复制失败'));
    }
  }

  $: view = raw ? buildWorkbenchView(raw) : null;
  $: chart = buildMonitorChart(monitorPoints, 320, 160);
  $: chartDots = {
    cpu: chart.cpuPoints
      .split(/\s+/)
      .filter(Boolean)
      .map((item) => {
        const [x, y] = item.split(',').map(Number);
        return { x, y };
      }),
    mem: chart.memPoints
      .split(/\s+/)
      .filter(Boolean)
      .map((item) => {
        const [x, y] = item.split(',').map(Number);
        return { x, y };
      }),
  };
  $: latestMonitor = monitorPoints[monitorPoints.length - 1] ?? null;
  $: greeting = greetingOf(new Date().getHours());
  $: today = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  function greetingOf(hour: number): string {
    if (hour < 6) return '夜深了';
    if (hour < 12) return '早上好';
    if (hour < 14) return '中午好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }

  function applyLayout(widgets: WorkbenchWidgetView[]) {
    const merged = mergeWidgetsWithLayout(widgets, layout);
    visibleWidgets = merged.visible;
    hiddenWidgets = merged.hidden;
  }

  function startLayoutEdit() {
    layoutEditing = true;
    layoutTip = $t('拖动卡片调整顺序，点击隐藏按钮可隐藏卡片');
  }

  function cancelLayoutEdit() {
    layoutEditing = false;
    layoutTip = '';
    if (view) applyLayout(view.widgets);
  }

  function onDropOn(target: string) {
    if (!layoutEditing || !draggingName) return;
    visibleWidgets = moveWidget(visibleWidgets, draggingName, target);
    draggingName = '';
  }

  function hideWidget(name: string) {
    const index = visibleWidgets.findIndex((item) => item.name === name);
    if (index < 0) return;
    const [widget] = visibleWidgets.splice(index, 1);
    visibleWidgets = [...visibleWidgets];
    hiddenWidgets = [...hiddenWidgets, widget];
  }

  function restoreWidget(name: string) {
    const index = hiddenWidgets.findIndex((item) => item.name === name);
    if (index < 0) return;
    const [widget] = hiddenWidgets.splice(index, 1);
    hiddenWidgets = [...hiddenWidgets];
    visibleWidgets = [...visibleWidgets, widget];
  }

  async function saveLayoutChanges() {
    savingLayout = true;
    try {
      const map = buildWidgetLayout(visibleWidgets, hiddenWidgets);
      if (await layoutLoader.save(map)) {
        layout = map;
        layoutTip = $t('布局已保存');
      } else {
        layoutTip = $t('布局保存失败');
      }
    } finally {
      savingLayout = false;
    }
  }

  async function resetLayoutChanges() {
    savingLayout = true;
    try {
      if (await layoutLoader.reset()) {
        layout = {};
        layoutTip = $t('布局已重置');
        if (view) applyLayout(view.widgets);
      } else {
        layoutTip = $t('布局重置失败');
      }
    } finally {
      savingLayout = false;
    }
  }

  async function load() {
    loading = true;
    error = '';
    try {
      const result = await loader.load();
      if (result.data) {
        raw = result.data;
        if (!layoutEditing) {
          layout = await layoutLoader.load();
          // 后端按布局把隐藏卡片放进 hiddenWidgets；合并后再按布局标记为可恢复，否则保存后无法恢复
          const data = result.data as WorkbenchData & { hiddenWidgets?: WorkbenchData['widgets'] };
          const widgets = [...(data.widgets ?? []), ...(data.hiddenWidgets ?? [])];
          applyLayout(buildWorkbenchView({ ...data, widgets }).widgets);
        }
        syncPolling();
      } else {
        error = result.error || $t('工作台加载失败');
      }
    } catch (ex) {
      error = ex instanceof Error ? ex.message : String(ex);
    } finally {
      loading = false;
    }
  }

  async function pollMonitor() {
    if (polling) return;
    polling = true;
    try {
      monitorPoints = appendMonitorPoint(monitorPoints, await loader.pollMonitor());
    } catch {
      // 监控曲线属于增强信息，单次失败不打断工作台主流程
    } finally {
      polling = false;
    }
  }

  function startPolling() {
    if (timer) return;
    void pollMonitor();
    timer = setInterval(() => void pollMonitor(), MONITOR_POLL_INTERVAL);
  }

  function stopPolling() {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  }

  function syncPolling() {
    if (view?.hasChartWidget) startPolling();
    else stopPolling();
  }

  onMount(() => {
    void load();
    return stopPolling;
  });

  onDestroy(() => {
    stopPolling();
    diagnoseAbort?.abort();
  });
</script>

<svelte:head>
  <title>{$t('首页')} - {$siteTitle}</title>
</svelte:head>

{#if loading && !view}
  <div class="py-16 text-center text-sm" style="color: var(--text-secondary)">{$t('正在加载工作台…')}</div>
{:else if error && !view}
  <div class="card p-6">
    <p class="text-sm font-medium" style="color: #dc2626">{$t('工作台加载失败：{0}', error)}</p>
    <button class="mt-3 rounded border px-3 py-1.5 text-sm" style="border-color: var(--border)" onclick={load}>{$t('重试')}</button>
  </div>
{:else}
  <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
    <div class="min-w-0">
      <h2 class="text-2xl font-bold">{$t(`${greeting}，{0}`, view?.displayName || $displayName || '-')}</h2>
      <p class="mt-1 text-sm" style="color: var(--text-secondary)">
        {today}{view?.roleText ? ` · ${$t(view.roleText)}` : ''}
      </p>
    </div>
    <div class="flex shrink-0 gap-2">
      {#if layoutEditing}
        <button class="whitespace-nowrap rounded border px-3 py-1.5 text-sm" style="border-color: var(--border)" disabled={savingLayout} onclick={saveLayoutChanges}>{$t('保存')}</button>
        <button class="whitespace-nowrap rounded border px-3 py-1.5 text-sm" style="border-color: var(--border)" disabled={savingLayout} onclick={resetLayoutChanges}>{$t('重置')}</button>
        <button class="whitespace-nowrap rounded px-3 py-1.5 text-sm" onclick={cancelLayoutEdit}>{$t('完成')}</button>
      {:else}
        <button class="whitespace-nowrap rounded border px-3 py-1.5 text-sm" style="border-color: var(--border)" onclick={startLayoutEdit}>{$t('编辑布局')}</button>
      {/if}
      <button class="whitespace-nowrap rounded border px-3 py-1.5 text-sm" style="border-color: var(--border)" disabled={loading} onclick={load}>
        {$t('刷新')}
      </button>
      {#if aiEnabled}
        <button class="whitespace-nowrap rounded border px-3 py-1.5 text-sm" style="border-color: var(--primary); color: var(--primary)" onclick={runDiagnose} data-testid="ai-diagnose">
          {$t('AI诊断')}
        </button>
      {/if}
    </div>
  </div>

  {#if layoutTip}
    <p class="mb-4 rounded border p-3 text-sm" style="border-color: #3b82f6; color: #1d4ed8">{layoutTip}</p>
  {/if}

  {#if layoutEditing && hiddenWidgets.length}
    <div class="mb-4">
      <p class="mb-2 text-sm" style="color: var(--text-secondary)">{$t('已隐藏的卡片')}</p>
      <div class="flex flex-wrap gap-2">
        {#each hiddenWidgets as widget}
          <button class="rounded-full border px-3 py-1 text-sm" style="border-color: var(--border)" onclick={() => restoreWidget(widget.name)}>
            {widget.title}{$t('（点击恢复）')}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  {#if error}
    <p class="mb-4 rounded border p-3 text-sm" style="border-color: #f59e0b; color: #b45309">{error}</p>
  {/if}

  {#if view?.kpis.length}
    <div class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {#each view.kpis as kpi}
        <div
          class="card p-4 {kpi.url ? 'cursor-pointer' : ''}"
          style="border-left: 4px solid {kpiColor(kpi.color)}"
          onclick={() => kpi.url && goto(kpi.url)}
          role={kpi.url ? 'link' : undefined}
        >
          <p class="text-sm" style="color: var(--text-secondary)">{kpi.label}</p>
          <p class="mt-1 text-3xl font-bold">{kpi.value}</p>
          {#if kpi.trend}
            <p class="mt-1 text-xs" style="color: var(--text-secondary)">{kpi.trend}</p>
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  {#if visibleWidgets.length}
    <div class="grid grid-cols-12 gap-4">
      {#each visibleWidgets as widget}
        <div
          class="card col-span-12 p-4"
          style="grid-column: span {widget.cols} / span {widget.cols}"
          data-widget={widget.name}
          draggable={layoutEditing}
          ondragstart={() => (draggingName = widget.name)}
          ondragover={(e) => e.preventDefault()}
          ondrop={() => onDropOn(widget.name)}
        >
          <div class="mb-3 flex items-center gap-2">
            <h3 class="text-base font-semibold">{widget.title}</h3>
            {#if layoutEditing}
              <button class="ml-auto text-sm underline" onclick={() => hideWidget(widget.name)}>{$t('隐藏')}</button>
            {/if}
          </div>

          {#if widget.kind === 'monitor'}
            {#if monitorPoints.length > 1}
              <svg viewBox="0 0 {chart.width} {chart.height}" class="h-40 w-full" preserveAspectRatio="none">
                <polyline points={chart.cpuPoints} fill="none" stroke="#4f46e5" stroke-width="2" vector-effect="non-scaling-stroke" />
                <polyline points={chart.memPoints} fill="none" stroke="#059669" stroke-width="2" vector-effect="non-scaling-stroke" />
                {#each chartDots.cpu as dot, index (index)}
                  <line x1={dot.x} y1={dot.y} x2={dot.x} y2={dot.y} stroke="#4f46e5" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke" />
                {/each}
                {#each chartDots.mem as dot, index (index)}
                  <line x1={dot.x} y1={dot.y} x2={dot.x} y2={dot.y} stroke="#059669" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke" />
                {/each}
              </svg>
            {:else}
              <div class="monitor-placeholder">{$t('图表加载中…')}</div>
            {/if}
            <div class="flex gap-4 text-xs" style="color: var(--text-secondary)">
              <span>CPU {latestMonitor?.cpu ?? 0}%</span>
              <span>{$t('内存 {0}%', latestMonitor?.memory ?? 0)}</span>
              {#if latestMonitor?.memUsed != null && latestMonitor?.memTotal}
                <span>{latestMonitor.memUsed} / {latestMonitor.memTotal} MB</span>
              {/if}
            </div>
          {:else if widget.kind === 'profile' && widget.profile}
            <div class="mb-3 flex items-center gap-3">
              <div class="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-600 font-semibold text-white">
                {widget.profile.initial}
              </div>
              <div>
                <p class="font-medium">{widget.profile.displayName}</p>
                <div class="mt-1 flex flex-wrap gap-1 text-xs">
                  <span class="rounded px-1.5 py-0.5" style="background: var(--bg-secondary)">
                    {widget.profile.online ? $t('在线') : $t('离线')}
                  </span>
                  {#each widget.profile.roles as role}
                    <span class="rounded px-1.5 py-0.5" style="background: var(--bg-secondary)">{role}</span>
                  {/each}
                </div>
              </div>
            </div>
            <div class="mt-1">
              {#each widget.profile.rows as row, i}
                <div class="profile-row">
                  <span class="profile-label">{profileLabels[i] || row.key}</span>
                  <span class="profile-value">{row.text}</span>
                </div>
              {/each}
            </div>
          {:else if widget.kind === 'quickLinks'}
            {#if widget.links?.length}
              <div class="quick-grid">
                {#each widget.links as link}
                  <a class="quick-link" href={link.url}>
                    <Icon name={quickIcon(link.url)} class="h-4 w-4" />
                    <span>{link.name}</span>
                  </a>
                {/each}
              </div>
            {:else}
              <p class="text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
            {/if}
          {:else if widget.kind === 'loginLog'}
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <section>
                <p class="mb-1 text-xs" style="color: var(--text-secondary)">{$t('最近登录')}</p>
                {#if widget.logins?.length}
                  <ul>
                    {#each widget.logins as item, i}
                      <li class="flex justify-between gap-2 border-b py-1 text-sm" style="border-color: var(--border)">
                        <span>{item.title}</span>
                        <span class="text-xs" style="color: var(--text-secondary)">{item.subtitle} · {item.time}</span>
                      </li>
                    {/each}
                  </ul>
                {:else}
                  <p class="text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
                {/if}
              </section>
              <section>
                <p class="mb-1 text-xs" style="color: var(--text-secondary)">{$t('在线用户')}</p>
                {#if widget.onlines?.length}
                  <ul>
                    {#each widget.onlines as item, i}
                      <li class="flex justify-between gap-2 border-b py-1 text-sm" style="border-color: var(--border)">
                        <span>{item.title}</span>
                        <span class="text-xs" style="color: var(--text-secondary)">{item.subtitle} · {item.time}</span>
                      </li>
                    {/each}
                  </ul>
                {:else}
                  <p class="text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
                {/if}
              </section>
            </div>
          {:else if widget.kind === 'kv' && widget.rows?.length}
            <dl>
              {#each widget.rows as row}
                <div class="flex gap-4 border-b py-1.5 text-sm" style="border-color: var(--border)">
                  <dt class="min-w-24" style="color: var(--text-secondary)">{row.key}</dt>
                  <dd>
                    {#if row.link}
                      <a href={row.link.href} target={row.link.external ? '_blank' : undefined} rel="noopener noreferrer">{row.link.text}</a>
                    {:else}
                      {row.text}
                    {/if}
                  </dd>
                </div>
              {/each}
            </dl>
          {:else if widget.kind === 'text'}
            <p class="text-sm">{widget.text}</p>
          {:else}
            <p class="text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  {#if view && !view.hasContent}
    <p class="py-16 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
  {/if}
{/if}

<!-- AI 系统诊断 -->
{#if diagnoseOpen}
  <div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/50" role="dialog" aria-modal="true">
    <div class="card m-4 flex max-h-[86vh] w-full max-w-2xl flex-col">
      <div class="mb-2 flex items-center justify-between gap-2">
        <h3 class="text-lg font-bold">{$t('AI系统诊断')}</h3>
        <span class="text-[11px]" style="color: var(--text-secondary)">{$t('诊断中')}：{diagnosing ? $t('是') : $t('否')}</span>
      </div>
      {#if diagnoseError}
        <div class="mb-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{diagnoseError}</div>
      {/if}
      <div class="min-h-40 flex-1 overflow-auto rounded border p-3 text-sm" style="border-color: var(--border); background: var(--bg-secondary)">
        {#if diagnoseText}
          <div class="markdown-body">{@html renderAiMarkdown(diagnoseText)}</div>
        {:else if diagnosing}
          <p style="color: var(--text-secondary)">{$t('正在加载…')}</p>
        {:else}
          <p style="color: var(--text-secondary)">{$t('暂无诊断内容')}</p>
        {/if}
      </div>
      <div class="mt-3 flex justify-end gap-2">
        {#if diagnosing}
          <button type="button" class="btn btn-outline" onclick={stopDiagnose}>{$t('停止')}</button>
        {:else}
          <button type="button" class="btn btn-outline" disabled={!diagnoseText} onclick={copyDiagnose}>{$t('复制')}</button>
          <button type="button" class="btn btn-primary" onclick={runDiagnose}>{$t('开始诊断')}</button>
        {/if}
        <button type="button" class="btn btn-outline" onclick={() => (diagnoseOpen = false)}>{$t('关闭')}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .quick-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .quick-link {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text);
    font-size: 13px;
    text-decoration: none;
    transition: border-color 0.18s, color 0.18s, background-color 0.18s;
  }
  .quick-link:hover {
    border-color: var(--primary);
    color: var(--primary);
    background: var(--primary-weak);
  }
  .profile-row {
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 3px 0;
    font-size: 13px;
  }
  .profile-label {
    flex: 0 0 72px;
    color: var(--text-secondary);
  }
  .profile-value {
    flex: 1 1 auto;
    min-width: 0;
    word-break: break-all;
  }
  .monitor-placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 128px;
    color: var(--text-3);
    font-size: 12px;
    background: repeating-linear-gradient(0deg, transparent, transparent 27px, var(--border) 28px);
  }
  .markdown-body :global(pre) {
    background: var(--bg);
    border-radius: 6px;
    padding: 8px;
    overflow-x: auto;
    font-size: 12px;
  }
  .markdown-body :global(code) {
    font-family: ui-monospace, Consolas, monospace;
  }
  .markdown-body :global(h1),
  .markdown-body :global(h2),
  .markdown-body :global(h3) {
    font-weight: 600;
    margin: 8px 0 4px;
  }
  .markdown-body :global(p) {
    margin: 4px 0;
  }
  .markdown-body :global(ul) {
    list-style: disc;
    padding-inline-start: 20px;
  }
</style>

