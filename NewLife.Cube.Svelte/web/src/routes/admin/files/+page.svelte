<script lang="ts">
  /**
   * 文件管理：浏览、上传、下载、删除、压缩/解压、复制/粘贴/移动。
   *
   * 端点：GET /api/Admin/File?r=，POST /api/Admin/File/{Upload|Delete|Compress|Decompress|Copy|Paste|Move|Download}。
   * 动作类接口是 MVC 常规路由（不带 /api），这里用 fetch 绝对地址调用，避免被 API 前缀重写。
   */
  import { onMount } from 'svelte';
  import { t } from '#lib/utils/i18n.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import { getApi } from '#lib/api.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { filenameFromDisposition, saveBlob } from '#lib/utils/upload.ts';
  import { validateEntryName } from '#lib/utils/fileEntry.ts';
  import StatePage from '#lib/components/StatePage.svelte';

  interface FileItem {
    Name: string;
    FullName: string;
    Raw: string;
    Directory: boolean;
    Size?: string;
    LastWrite?: string;
  }

  /** 大小写不敏感取字段（后端默认 PascalCase，兼容 camelCase） */
  function readField(row: Record<string, unknown>, name: string): unknown {
    if (name in row) return row[name];
    const lower = name.toLowerCase();
    for (const key of Object.keys(row)) {
      if (key.toLowerCase() === lower) return row[key];
    }
    return undefined;
  }

  /** 归一文件项，保证页面只处理 PascalCase */
  function toFileItem(row: Record<string, unknown>): FileItem {
    return {
      Name: String(readField(row, 'name') ?? ''),
      FullName: String(readField(row, 'fullName') ?? ''),
      Raw: String(readField(row, 'raw') ?? ''),
      Directory: readField(row, 'directory') === true || String(readField(row, 'directory')) === 'true',
      Size: readField(row, 'size') == null ? undefined : String(readField(row, 'size')),
      LastWrite: readField(row, 'lastWrite') == null ? undefined : String(readField(row, 'lastWrite')),
    };
  }

  let path = $state('');
  let items: FileItem[] = $state([]);
  let loading = $state(false);
  let busy = $state(false);
  let error = $state('');
  let disabled = $state(false);
  let keyword = $state('');
  let sort = $state<'name' | 'time' | 'size'>('name');
  let sortDesc = $state(false);
  let clipboard = $state('');
  let fileInput: HTMLInputElement | null = $state(null);
  /** 新建文件夹 / 重命名弹窗（H-05） */
  let nameDialog = $state<{ mode: 'mkdir' | 'rename'; target?: FileItem; value: string; error: string } | null>(null);
  let nameSubmitting = $state(false);

  const crumbs = $derived.by(() => {
    const parts = path.split('/').filter(Boolean);
    const out = [{ name: '/', path: '' }];
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      out.push({ name: part, path: acc });
    }
    return out;
  });

  const shown = $derived.by(() => {
    const text = keyword.trim().toLowerCase();
    const list = items.filter((item) => !text || item.Name.toLowerCase().includes(text));
    const sorted = [...list].sort((a, b) => {
      if (a.Directory !== b.Directory) return a.Directory ? -1 : 1;
      let value = 0;
      if (sort === 'time') value = String(a.LastWrite ?? '').localeCompare(String(b.LastWrite ?? ''));
      else if (sort === 'size') value = String(a.Size ?? '').localeCompare(String(b.Size ?? ''), undefined, { numeric: true });
      else value = a.Name.localeCompare(b.Name);
      return sortDesc ? -value : value;
    });
    return sorted;
  });

  const absolute = (url: string) => (typeof window !== 'undefined' ? window.location.origin + url : url);

  async function load() {
    loading = true;
    error = '';
    disabled = false;
    try {
      const token = getApi().tokenManager.getToken();
      const response = await fetch(absolute(`/api/Admin/File?r=${encodeURIComponent(path)}`), {
        credentials: 'include',
        headers: token ? { Authorization: token } : {},
      });
      const body = (await response.json().catch(() => null)) as { code?: number; message?: string; data?: Record<string, unknown>[] } | null;
      if (!response.ok || (body?.code && body.code !== 0)) {
        const message = body?.message || `HTTP ${response.status}`;
        if (response.status === 403 || /not enabled|未启用|文件管理/i.test(message)) {
          disabled = true;
          error = message;
        } else {
          error = message;
        }
        items = [];
        return;
      }
      items = Array.isArray(body?.data) ? body!.data.map(toFileItem) : [];
    } catch (e) {
      error = e instanceof Error ? e.message : $t('文件列表加载失败');
      items = [];
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });

  function enter(item: FileItem) {
    if (!item.Directory) return;
    path = item.FullName;
    keyword = '';
    void load();
  }

  function up() {
    const parts = path.split('/').filter(Boolean);
    parts.pop();
    path = parts.join('/');
    void load();
  }

  function toggleSort(next: 'name' | 'time' | 'size') {
    if (sort === next) sortDesc = !sortDesc;
    else {
      sort = next;
      sortDesc = false;
    }
  }

  async function postForm(url: string, params: Record<string, string>, file?: File): Promise<unknown> {
    const token = getApi().tokenManager.getToken();
    const body = new FormData();
    for (const [key, value] of Object.entries(params)) body.append(key, value);
    if (file) body.append('file', file);
    const response = await fetch(absolute(url), {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: token } : {},
      body,
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const json = (await response.json().catch(() => null)) as { code?: number; message?: string; data?: unknown } | null;
      if (json?.code && json.code !== 0) throw new Error(json.message || $t('操作失败'));
      return json?.data;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return null;
  }

  async function run(label: string, url: string, params: Record<string, string>, file?: File) {
    if (busy) return;
    busy = true;
    try {
      await postForm(url, params, file);
      toast.success(`${label}：${$t('操作成功')}`);
      await load();
    } catch (e) {
      toast.error(`${label}：${e instanceof Error ? e.message : $t('操作失败')}`);
    } finally {
      busy = false;
    }
  }

  function chooseFile() {
    fileInput?.click();
  }

  /** 打开新建文件夹弹窗（当前目录） */
  function openMkdir() {
    nameDialog = { mode: 'mkdir', value: '', error: '' };
  }

  /** 打开重命名弹窗（文件与目录都支持） */
  function openRename(item: FileItem) {
    nameDialog = { mode: 'rename', target: item, value: item.Name, error: '' };
  }

  /** 提交新建/重命名：名称非空且不含 / \ ..（服务端会再校验一次） */
  async function submitName() {
    if (!nameDialog || nameSubmitting) return;
    const dialog = nameDialog;
    const invalid = validateEntryName(dialog.value);
    if (invalid) {
      dialog.error = invalid === 'empty' ? $t('名称不能为空') : $t('名称不能包含 / \\ 或 ..');
      return;
    }
    const name = dialog.value.trim();
    nameSubmitting = true;
    try {
      if (dialog.mode === 'mkdir') await postForm('/api/Admin/File/Mkdir', { r: path, name });
      else await postForm('/api/Admin/File/Rename', { r: dialog.target?.FullName || '', name });
      toast.success(dialog.mode === 'mkdir' ? $t('文件夹已创建') : $t('重命名成功'));
      nameDialog = null;
      await load();
    } catch (e) {
      dialog.error = e instanceof Error ? e.message : $t('操作失败');
    } finally {
      nameSubmitting = false;
    }
  }

  async function onUpload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await run($t('上传'), '/api/Admin/File/Upload', { r: path }, file);
  }

  function copy(item: FileItem) {
    clipboard = item.FullName;
    toast.info(`${$t('复制')}：${item.Name}`);
  }

  async function paste(move: boolean) {
    if (!clipboard) {
      toast.warning($t('请先复制文件或目录'));
      return;
    }
    await run(move ? $t('移动') : $t('粘贴'), move ? '/api/Admin/File/Move' : '/api/Admin/File/Paste', { r: path });
    clipboard = '';
  }

  async function download(item: FileItem) {
    busy = true;
    try {
      const token = getApi().tokenManager.getToken();
      const response = await fetch(absolute('/api/Admin/File/Download'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: token } : {}),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ r: item.FullName }).toString(),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const name = filenameFromDisposition(response.headers.get('content-disposition')) || `${item.Name}.zip`;
      saveBlob(blob, name);
      toast.success(`${$t('下载')}：${name}`);
    } catch (e) {
      toast.error(`${$t('下载')}：${e instanceof Error ? e.message : $t('操作失败')}`);
    } finally {
      busy = false;
    }
  }

  function sizeText(item: FileItem): string {
    if (item.Size) return item.Size;
    return item.Directory ? '-' : '0 B';
  }
</script>

<svelte:head>
  <title>{$t('文件管理')} - {$siteTitle}</title>
</svelte:head>

<div class="files-page">
  <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1 class="text-xl font-bold">{$t('文件管理')}</h1>
      <p class="mt-1 text-xs" style="color: var(--text-secondary)">{$t('路径')}：/{path}</p>
    </div>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="btn btn-primary btn-sm" disabled={busy} onclick={chooseFile}>{$t('上传文件')}</button>
      <button type="button" class="btn btn-outline btn-sm" disabled={busy} onclick={openMkdir}>{$t('新建文件夹')}</button>
      <button type="button" class="btn btn-outline btn-sm" disabled={busy || !clipboard} onclick={() => paste(false)}>{$t('粘贴')}</button>
      <button type="button" class="btn btn-outline btn-sm" disabled={busy || !clipboard} onclick={() => paste(true)}>{$t('移动')}</button>
      <button type="button" class="btn btn-outline btn-sm" disabled={loading} onclick={() => load()}>{$t('刷新')}</button>
    </div>
  </div>

  {#if disabled}
    <StatePage status="unsupported" title={$t('文件管理器未启用')} message={error || $t('未启用文件管理，请在系统设置中开启')} compact showHome={false} />
  {:else}
    <div class="card p-0">
      <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2" style="border-color: var(--border)">
        <button type="button" class="btn btn-outline btn-sm" disabled={!path} onclick={up}>↑ {$t('返回上一页')}</button>
        <nav class="flex flex-wrap items-center gap-1 text-xs" aria-label={$t('路径')}>
          {#each crumbs as crumb (crumb.path)}
            <a class="underline" style="color: var(--primary)" href="#{crumb.path}" onclick={(event) => { event.preventDefault(); path = crumb.path; void load(); }}>{crumb.name}</a>
            <span>/</span>
          {/each}
        </nav>
        <input class="input ml-auto max-w-56 py-1 text-xs" bind:value={keyword} placeholder={$t('搜索')} />
        {#if clipboard}
          <span class="rounded bg-indigo-50 px-2 py-1 text-[11px] text-indigo-600">{$t('复制')}：{clipboard}</span>
        {/if}
      </div>

      {#if loading}
        <p class="py-12 text-center text-sm" style="color: var(--text-secondary)">{$t('加载中…')}</p>
      {:else if error}
        <StatePage status="500" message={error} compact showHome={false} actionText={$t('重试')} onAction={load} />
      {:else if shown.length === 0}
        <p class="py-14 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
      {:else}
        <div class="overflow-auto">
          <table class="data-table" style="min-width: 680px">
            <thead>
              <tr>
                <th class="px-3 py-2"><button type="button" class="underline" onclick={() => toggleSort('name')}>{$t('名称')}{sort === 'name' ? (sortDesc ? ' ▼' : ' ▲') : ''}</button></th>
                <th class="px-3 py-2" style="width: 100px"><button type="button" class="underline" onclick={() => toggleSort('size')}>{$t('大小')}{sort === 'size' ? (sortDesc ? ' ▼' : ' ▲') : ''}</button></th>
                <th class="px-3 py-2" style="width: 160px"><button type="button" class="underline" onclick={() => toggleSort('time')}>{$t('修改时间')}{sort === 'time' ? (sortDesc ? ' ▼' : ' ▲') : ''}</button></th>
                <th class="px-3 py-2" style="width: 320px">{$t('操作')}</th>
              </tr>
            </thead>
            <tbody>
              {#each shown as item (item.FullName)}
                <tr>
                  <td class="px-3 py-1.5">
                    {#if item.Directory}
                      <button type="button" class="inline-flex items-center gap-1 text-xs font-medium" style="color: var(--primary)" onclick={() => enter(item)}>
                        <span aria-hidden="true">📁</span>{item.Name}
                      </button>
                    {:else}
                      <span class="inline-flex items-center gap-1 text-xs"><span aria-hidden="true">📄</span>{item.Name}</span>
                    {/if}
                  </td>
                  <td class="px-3 py-1.5 text-xs" style="color: var(--text-secondary)">{sizeText(item)}</td>
                  <td class="px-3 py-1.5 text-xs" style="color: var(--text-secondary)">{String(item.LastWrite ?? '').replace('T', ' ').slice(0, 19)}</td>
                  <td class="px-3 py-1.5">
                    <div class="flex flex-wrap gap-2 text-[11px]">
                      {#if item.Directory}
                        <button type="button" class="underline" onclick={() => enter(item)}>{$t('打开')}</button>
                      {:else}
                        <button type="button" class="underline" disabled={busy} onclick={() => download(item)}>{$t('下载')}</button>
                      {/if}
                      <button type="button" class="underline" onclick={() => copy(item)}>{$t('复制')}</button>
                      <button type="button" class="underline" onclick={() => openRename(item)}>{$t('重命名')}</button>
                      <button type="button" class="underline text-amber-600" disabled={busy} onclick={() => run($t('压缩'), '/api/Admin/File/Compress', { r: item.FullName })}>{$t('压缩')}</button>
                      {#if item.Name.toLowerCase().endsWith('.zip') || item.Name.toLowerCase().endsWith('.rar') || item.Name.toLowerCase().endsWith('.7z')}
                        <button type="button" class="underline text-amber-600" disabled={busy} onclick={() => run($t('解压'), '/api/Admin/File/Decompress', { r: item.FullName })}>{$t('解压')}</button>
                      {/if}
                      <button type="button" class="text-red-600 underline" disabled={busy} onclick={() => { if (confirm(`${$t('确认删除')} ${item.Name}？`)) void run($t('删除'), '/api/Admin/File/Delete', { r: item.FullName }); }}>{$t('删除')}</button>
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <p class="mt-2 text-[11px]" style="color: var(--text-secondary)">
      {$t('路径')}：{path || '/'} · {shown.length} {$t('项')} · {$t('文件管理受 CubeSetting.EnableFileManager 与权限控制')}
    </p>
  {/if}

  <input bind:this={fileInput} type="file" class="hidden" onchange={onUpload} />

  {#if nameDialog}
    <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
      <div class="card m-4 w-full max-w-sm">
        <h3 class="mb-3 text-lg font-bold">{nameDialog.mode === 'mkdir' ? $t('新建文件夹') : $t('重命名')}</h3>
        <label class="mb-1 block text-xs" style="color: var(--text-secondary)" for="file-entry-name">
          {nameDialog.mode === 'mkdir' ? $t('文件夹名称') : $t('新名称')}
        </label>
        <input
          id="file-entry-name"
          class="input"
          bind:value={nameDialog.value}
          placeholder={nameDialog.mode === 'mkdir' ? $t('文件夹名称') : $t('新名称')}
          onkeydown={(event) => {
            if (event.key === 'Enter') void submitName();
          }}
        />
        {#if nameDialog.error}
          <p class="mt-1 text-xs" style="color: var(--danger)">{nameDialog.error}</p>
        {/if}
        {#if nameDialog.mode === 'rename' && nameDialog.target}
          <p class="mt-1 text-xs" style="color: var(--text-secondary)">{$t('当前名称')}：{nameDialog.target.Name}</p>
        {/if}
        <div class="mt-4 flex justify-end gap-3">
          <button type="button" class="btn btn-outline" onclick={() => (nameDialog = null)}>{$t('取消')}</button>
          <button type="button" class="btn btn-primary" disabled={nameSubmitting} onclick={submitName}>
            {nameSubmitting ? $t('保存中...') : $t('确定')}
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .files-page {
    max-width: 1180px;
  }
</style>
