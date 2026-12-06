<script lang="ts">
  /**
   * 系统工具：数据库、值集、通知发送、工作台部件与特殊页入口。
   *
   * 数据库/值集走属性路由 `/api/Admin/*`；动作型接口（通知发送、备份）是 MVC 常规路由，
   * 用绝对地址 fetch，避免被 API 前缀重写。后端未提供的定时作业显示降级说明。
   */
  import { onMount } from 'svelte';
  import { t } from '#lib/utils/i18n.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import { getApi } from '#lib/api.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { NOTIFY_CATEGORIES, NOTIFY_CHANNELS, categoryLabel, formatRelativeTime, levelColor } from '#lib/utils/notify.ts';
  import StatePage from '#lib/components/StatePage.svelte';
  import Icon from '#lib/components/Icon.svelte';

  type Tab = 'overview' | 'database' | 'lov' | 'notify';

  interface DbItem {
    Name?: string;
    name?: string;
    Type?: string;
    type?: string;
    Version?: string;
    version?: string;
    Driver?: string;
    driver?: string;
    Tables?: number;
    tables?: number;
    Entities?: number;
    entities?: number;
    Backups?: number;
    backups?: number;
  }

  interface DbSchema {
    Name?: string;
    TableName?: string;
    DisplayName?: string;
    Count?: number;
  }

  interface LovRow {
    lovCode?: string;
    name?: string;
    type?: string;
    source?: string;
    enabled?: boolean;
    remark?: string;
  }

  interface NotifyRecord {
    Id: number;
    BizId?: string;
    Title?: string;
    Channel?: string;
    Category?: string;
    Level?: string;
    Success?: boolean;
    Read?: boolean;
    CreateTime?: string;
  }

  let tab = $state<Tab>('overview');
  let busy = $state(false);

  // 数据库
  let databases: DbItem[] = $state([]);
  let dbLoading = $state(false);
  let selectedDb = $state('');
  let tables: DbSchema[] = $state([]);
  let entities: DbSchema[] = $state([]);
  let dbDiff: Record<string, unknown> | null = $state(null);
  let dbView = $state<'tables' | 'entities' | 'diff'>('tables');

  // 值集
  let lovRows: LovRow[] = $state([]);
  let lovLoading = $state(false);
  let lovError = $state('');

  // 通知发送
  let title = $state('');
  let content = $state('');
  let category = $state('System');
  let level = $state('Info');
  let channels = $state<string[]>(['InApp']);
  let userIds = $state('');
  let link = $state('');
  let sending = $state(false);
  let records: NotifyRecord[] = $state([]);
  let templates: Array<Record<string, unknown>> = $state([]);
  let recordsLoading = $state(false);

  const dbName = (item: DbItem) => item.Name || item.name || '';
  const absolute = (url: string) => (typeof window !== 'undefined' ? window.location.origin + url : url);

  async function getJson<T>(url: string, params?: Record<string, unknown>): Promise<T> {
    const response = await getApi().client.get(url, { params });
    const body = response?.data as { code?: number; message?: string; data?: T } | undefined;
    if (body?.code && body.code !== 0) throw new Error(body.message || $t('请求失败'));
    return (body?.data ?? null) as T;
  }

  async function postAbsolute<T>(url: string, data?: unknown): Promise<T> {
    const token = getApi().tokenManager.getToken();
    const response = await fetch(absolute(url), {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: token } : {}),
        'Content-Type': 'application/json',
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const body = (await response.json().catch(() => null)) as { code?: number; message?: string; data?: T } | null;
    if (!response.ok || (body?.code && body.code !== 0)) throw new Error(body?.message || `HTTP ${response.status}`);
    return (body?.data ?? null) as T;
  }

  async function getAbsolute<T>(url: string): Promise<T> {
    const token = getApi().tokenManager.getToken();
    const response = await fetch(absolute(url), {
      credentials: 'include',
      headers: token ? { Authorization: token } : {},
    });
    const body = (await response.json().catch(() => null)) as { code?: number; message?: string; data?: T } | null;
    if (!response.ok || (body?.code && body.code !== 0)) throw new Error(body?.message || `HTTP ${response.status}`);
    return (body?.data ?? null) as T;
  }

  async function loadDatabases() {
    dbLoading = true;
    try {
      databases = (await getJson<DbItem[]>('/api/Admin/Db')) ?? [];
      if (!selectedDb && databases.length) selectedDb = dbName(databases[0]);
      if (selectedDb) await loadDbDetail();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('数据库信息加载失败'));
    } finally {
      dbLoading = false;
    }
  }

  async function loadDbDetail() {
    if (!selectedDb) return;
    dbLoading = true;
    try {
      const [tableList, entityList, diff] = await Promise.all([
        getJson<DbSchema[]>('/api/Admin/Db/tables', { name: selectedDb }).catch(() => []),
        getJson<DbSchema[]>('/api/Admin/Db/entities', { name: selectedDb }).catch(() => []),
        getJson<Record<string, unknown>>('/api/Admin/Db/diff', { name: selectedDb }).catch(() => null),
      ]);
      tables = Array.isArray(tableList) ? tableList : [];
      entities = Array.isArray(entityList) ? entityList : [];
      dbDiff = diff;
    } finally {
      dbLoading = false;
    }
  }

  async function dbAction(label: string, url: string) {
    if (busy) return;
    busy = true;
    try {
      await postAbsolute(url);
      toast.success(`${label}：${$t('操作成功')}`);
      await loadDatabases();
    } catch (e) {
      toast.error(`${label}：${e instanceof Error ? e.message : $t('操作失败')}`);
    } finally {
      busy = false;
    }
  }

  async function loadLov() {
    lovLoading = true;
    lovError = '';
    try {
      const data = await getJson<LovRow[] | { items?: LovRow[] }>('/api/Admin/Lov');
      lovRows = Array.isArray(data) ? data : (data?.items ?? []);
    } catch (e) {
      lovError = e instanceof Error ? e.message : $t('值集加载失败');
      lovRows = [];
    } finally {
      lovLoading = false;
    }
  }

  async function loadNotify() {
    recordsLoading = true;
    try {
      const data = await getAbsolute<{ items?: NotifyRecord[] }>(
        `/api/Admin/NotificationSend/Records?pageIndex=1&pageSize=20`,
      );
      records = data?.items ?? [];
      templates = (await getAbsolute<Array<Record<string, unknown>>>('/api/Admin/NotificationSend/Templates')) ?? [];
    } catch {
      records = [];
      templates = [];
    } finally {
      recordsLoading = false;
    }
  }

  onMount(() => {
    void loadDatabases();
    void loadLov();
    void loadNotify();
  });

  function switchTab(next: Tab) {
    tab = next;
    if (next === 'database' && databases.length === 0) void loadDatabases();
    if (next === 'lov' && lovRows.length === 0 && !lovLoading) void loadLov();
    if (next === 'notify' && records.length === 0) void loadNotify();
  }

  function toggleChannel(channel: string) {
    channels = channels.includes(channel) ? channels.filter((item) => item !== channel) : [...channels, channel];
  }

  async function sendNotification() {
    if (sending) return;
    if (!title.trim()) {
      toast.warning($t('请填写标题'));
      return;
    }
    if (channels.length === 0) {
      toast.warning($t('请选择渠道'));
      return;
    }
    sending = true;
    try {
      const ids = userIds.split(',').map((item) => Number(item.trim())).filter((item) => item > 0);
      const result = await postAbsolute<{ Recipients?: number; Records?: number }>('/api/Admin/NotificationSend/Send', {
        title,
        content,
        category,
        level,
        channels,
        userIds: ids,
        link: link || null,
      });
      toast.success($t('发送成功：{0} 条', result?.Records ?? 0));
      title = '';
      content = '';
      await loadNotify();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : $t('操作失败'));
    } finally {
      sending = false;
    }
  }
</script>

<svelte:head>
  <title>{$t('系统工具')} - {$siteTitle}</title>
</svelte:head>

<div class="tools-page">
  <div class="mb-4">
    <h1 class="text-xl font-bold">{$t('系统工具')}</h1>
    <p class="mt-1 text-xs" style="color: var(--text-secondary)">{$t('数据库 · 值集 · 通知发送 · 工作台部件 · 特殊页降级')}</p>
  </div>

  <div class="mb-3 flex flex-wrap gap-1 border-b" style="border-color: var(--border)">
    {#each [['overview', $t('概览')], ['database', $t('数据库')], ['lov', $t('值集')], ['notify', $t('通知发送')]] as [key, label] (key)}
      <button type="button" class="tab-btn" class:tab-btn-active={tab === key} onclick={() => switchTab(key as Tab)}>{$t(label)}</button>
    {/each}
  </div>

  {#if tab === 'overview'}
    <div class="tool-grid">
      <button type="button" class="tool-tile" onclick={() => switchTab('database')}>
        <span class="tile-icon"><Icon name="database" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('数据库')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('连接、表、实体与结构差异、备份与压缩')}</span></span>
      </button>
      <button type="button" class="tool-tile" onclick={() => switchTab('lov')}>
        <span class="tile-icon"><Icon name="book" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('值集')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('手工名值定义与代码声明值集')}</span></span>
      </button>
      <button type="button" class="tool-tile" onclick={() => switchTab('notify')}>
        <span class="tile-icon"><Icon name="bell" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('通知发送')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('多渠道路由、记录与模板')}</span></span>
      </button>
      <a class="tool-tile" href="/Admin/Index/Dashboard">
        <span class="tile-icon"><Icon name="chart" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('工作台部件')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('进入工作台查看与调整部件布局')}</span></span>
      </a>
      <a class="tool-tile" href="/admin/files">
        <span class="tile-icon"><Icon name="file" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('文件管理')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('浏览、上传、下载、压缩与移动')}</span></span>
      </a>
      <a class="tool-tile" href="/Cube/CronJob">
        <span class="tile-icon"><Icon name="clock" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('定时作业')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('Cron 调度、启停与立即执行')}</span></span>
      </a>
      <a class="tool-tile" href="/Admin/Log">
        <span class="tile-icon"><Icon name="file" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('系统日志')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('只读日志列表')}</span></span>
      </a>
      <a class="tool-tile" href="/Admin/UserOnline">
        <span class="tile-icon"><Icon name="users" class="h-5 w-5" /></span>
        <span><b class="block text-sm">{$t('在线用户')}</b><span class="text-xs" style="color: var(--text-secondary)">{$t('当前在线会话与设备')}</span></span>
      </a>
    </div>
  {:else if tab === 'database'}
    <div class="card p-0">
      <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2" style="border-color: var(--border)">
        <select class="input max-w-52 py-1.5 text-xs" value={selectedDb} onchange={(event) => { selectedDb = (event.currentTarget as HTMLSelectElement).value; void loadDbDetail(); }}>
          {#each databases as db (dbName(db))}
            <option value={dbName(db)}>{dbName(db)} · {db.type || db.Type || ''}</option>
          {/each}
        </select>
        <button type="button" class="btn btn-outline btn-sm" disabled={dbLoading} onclick={() => loadDatabases()}>{$t('刷新')}</button>
        <button type="button" class="btn btn-outline btn-sm" disabled={busy || !selectedDb} onclick={() => dbAction($t('备份'), `/api/Admin/Db/Backup?name=${encodeURIComponent(selectedDb)}`)}>{$t('备份')}</button>
        <button type="button" class="btn btn-outline btn-sm" disabled={busy || !selectedDb} onclick={() => dbAction($t('压缩数据库'), `/api/Admin/Db/compact?name=${encodeURIComponent(selectedDb)}`)}>{$t('压缩数据库')}</button>
        <span class="ml-auto text-[11px]" style="color: var(--text-secondary)">{dbLoading ? $t('加载中…') : `${tables.length} ${$t('数据表')} · ${entities.length} ${$t('实体')}`}</span>
      </div>
      <div class="flex gap-1 border-b px-3 py-1.5" style="border-color: var(--border)">
        <button type="button" class="tab-btn" class:tab-btn-active={dbView === 'tables'} onclick={() => (dbView = 'tables')}>{$t('数据表')}</button>
        <button type="button" class="tab-btn" class:tab-btn-active={dbView === 'entities'} onclick={() => (dbView = 'entities')}>{$t('实体')}</button>
        <button type="button" class="tab-btn" class:tab-btn-active={dbView === 'diff'} onclick={() => (dbView = 'diff')}>{$t('模型')} Diff</button>
      </div>
      <div class="max-h-[52vh] overflow-auto p-3">
        {#if dbView === 'tables'}
          <div class="flex flex-wrap gap-1.5">
            {#each tables as table (table.TableName ?? table.Name ?? '')}
              <span class="rounded border px-2 py-1 font-mono text-[11px]" style="border-color: var(--border)" title={table.DisplayName || table.Name || ''}>
                {table.TableName || table.Name}{#if typeof table.Count === 'number'}<span class="ml-1 opacity-60">({table.Count})</span>{/if}
              </span>
            {/each}
            {#if tables.length === 0}<p class="text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>{/if}
          </div>
        {:else if dbView === 'entities'}
          <table class="data-table">
            <thead><tr><th class="px-2 py-1">{$t('名称')}</th><th class="px-2 py-1">{$t('数据表')}</th><th class="px-2 py-1">{$t('大小')}</th></tr></thead>
            <tbody>
              {#each entities as entity (entity.Name ?? entity.TableName ?? '')}
                <tr>
                  <td class="px-2 py-1 text-xs">{entity.DisplayName || entity.Name}</td>
                  <td class="px-2 py-1 font-mono text-[11px]">{entity.TableName || entity.Name}</td>
                  <td class="px-2 py-1 text-[11px]" style="color: var(--text-secondary)">{entity.Count ?? '-'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <pre class="overflow-auto rounded p-2 text-[11px]" style="background: var(--bg-secondary)">{dbDiff ? JSON.stringify(dbDiff, null, 2) : $t('暂无数据')}</pre>
        {/if}
      </div>
    </div>
  {:else if tab === 'lov'}
    <div class="card p-0">
      <div class="flex items-center gap-2 border-b px-3 py-2" style="border-color: var(--border)">
        <button type="button" class="btn btn-outline btn-sm" disabled={lovLoading} onclick={loadLov}>{$t('刷新')}</button>
        <span class="text-[11px]" style="color: var(--text-secondary)">{$t('值集已代码优先：枚举与 [LovList] 由 LovRegistry 反射直读，本页仅列手工名值定义')}</span>
      </div>
      {#if lovLoading}
        <p class="py-10 text-center text-sm" style="color: var(--text-secondary)">{$t('加载中…')}</p>
      {:else if lovError}
        <StatePage status="500" message={lovError} compact showHome={false} actionText={$t('重试')} onAction={loadLov} />
      {:else if lovRows.length === 0}
        <p class="py-12 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
      {:else}
        <table class="data-table">
          <thead><tr><th class="px-2 py-1.5">Code</th><th class="px-2 py-1.5">{$t('名称')}</th><th class="px-2 py-1.5">Type</th><th class="px-2 py-1.5">Source</th><th class="px-2 py-1.5">{$t('是')}</th></tr></thead>
          <tbody>
            {#each lovRows as row (row.lovCode ?? row.name ?? '')}
              <tr>
                <td class="px-2 py-1.5 font-mono text-[11px]">{row.lovCode || row.name}</td>
                <td class="px-2 py-1.5 text-xs">{row.name || '-'}</td>
                <td class="px-2 py-1.5 text-xs">{row.type || '-'}</td>
                <td class="px-2 py-1.5 text-xs">{row.source || '-'}</td>
                <td class="px-2 py-1.5 text-xs">{row.enabled === false ? $t('否') : $t('是')}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </div>
  {:else}
    <div class="grid gap-3 lg:grid-cols-2">
      <div class="card">
        <h2 class="mb-3 text-sm font-semibold">{$t('通知发送')}</h2>
        <div class="space-y-2">
          <input class="input" bind:value={title} placeholder={$t('标题')} />
          <input class="input" bind:value={link} placeholder={$t('链接（可选）')} />
          <textarea class="input min-h-[90px]" bind:value={content} placeholder={$t('内容')}></textarea>
          <div class="flex flex-wrap gap-2">
            <select class="input max-w-40" bind:value={category}>
              {#each NOTIFY_CATEGORIES as item (item)}
                <option value={item}>{categoryLabel(item)}</option>
              {/each}
            </select>
            <select class="input max-w-32" bind:value={level}>
              <option value="Info">Info</option>
              <option value="Warn">Warn</option>
              <option value="Error">Error</option>
            </select>
            <input class="input max-w-48" bind:value={userIds} placeholder={$t('用户编号，逗号分隔（空=全部）')} />
          </div>
          <div class="flex flex-wrap gap-3">
            {#each NOTIFY_CHANNELS as channel (channel.key)}
              <label class="inline-flex items-center gap-1 text-xs">
                <input type="checkbox" checked={channels.includes(channel.key)} onchange={() => toggleChannel(channel.key)} />
                {$t(channel.label)}
              </label>
            {/each}
          </div>
          <button type="button" class="btn btn-primary btn-sm" disabled={sending} onclick={sendNotification}>{sending ? $t('发送') + '...' : $t('发送')}</button>
        </div>
      </div>

      <div class="card p-0">
        <div class="flex items-center justify-between border-b px-3 py-2" style="border-color: var(--border)">
          <h2 class="text-sm font-semibold">{$t('通知记录')}</h2>
          <button type="button" class="text-[11px] underline" onclick={loadNotify}>{$t('刷新')}</button>
        </div>
        <div class="max-h-[36vh] overflow-auto">
          {#if recordsLoading}
            <p class="py-8 text-center text-sm" style="color: var(--text-secondary)">{$t('加载中…')}</p>
          {:else if records.length === 0}
            <p class="py-8 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
          {:else}
            <ul>
              {#each records as record (record.Id)}
                <li class="flex items-center gap-2 border-b px-3 py-1.5 text-xs" style="border-color: var(--border)">
                  <span class="h-2 w-2 flex-none rounded-full" style="background: {levelColor(record.Level)}"></span>
                  <span class="min-w-0 flex-1 truncate">{record.Title || record.BizId || `#${record.Id}`}</span>
                  <span class="text-[10px]" style="color: var(--text-secondary)">{record.Channel} · {record.Success === false ? $t('失败行') : $t('成功行')}</span>
                  <span class="text-[10px]" style="color: var(--text-secondary)">{formatRelativeTime(record.CreateTime)}</span>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>

      <div class="card lg:col-span-2">
        <h2 class="mb-2 text-sm font-semibold">{$t('模板')}</h2>
        {#if templates.length === 0}
          <p class="text-xs" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
        {:else}
          <div class="flex flex-wrap gap-2">
            {#each templates as template, index (index)}
              <span class="rounded border px-2 py-1 font-mono text-[11px]" style="border-color: var(--border)">
                {String(template.Code ?? template.code ?? template.Name ?? index)}
              </span>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .tools-page {
    max-width: 1180px;
  }
  .tab-btn {
    border-bottom: 2px solid transparent;
    padding: 6px 12px;
    font-size: 13px;
    color: var(--text-secondary);
  }
  .tab-btn-active {
    border-color: var(--primary);
    color: var(--primary);
    font-weight: 600;
  }
  .tool-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 10px;
  }
  .tool-tile {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg);
    padding: 12px;
    text-align: left;
    color: var(--text);
  }
  .tool-tile:hover {
    border-color: var(--primary);
    box-shadow: var(--shadow-card);
  }
  .tool-tile-disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .tile-icon {
    display: grid;
    height: 32px;
    width: 32px;
    flex: none;
    place-items: center;
    border-radius: 8px;
    background: var(--bg-secondary);
    color: var(--text-secondary);
  }
</style>
