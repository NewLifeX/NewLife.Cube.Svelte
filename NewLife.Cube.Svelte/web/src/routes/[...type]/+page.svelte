<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte';
  import { page } from '$app/state';
  import * as echarts from 'echarts';
  import {
    Auth,
    EXPORT_FORMATS,
    getFieldValue,
    resolveColumnAlign,
    resolveColumnWidth,
    resolveModelKey,
    resolveWidget,
    toggleListView,
    shouldDisposeCharts,
    type DataField,
    type ToolbarItem,
  } from '@newlifex/cube';
  import { getApi } from '$lib/api';
  import { siteTitle } from '$lib/stores/app';
  import { getMenuPermission, user } from '$lib/stores/user';
  import { toast } from '$lib/stores/toast';
  import FieldInput from '$lib/components/FieldInput.svelte';
  import ColumnSetting from '$lib/components/ColumnSetting.svelte';
  import { applyColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '$lib/utils/prefs';
  import { buildSearchParams, isKeywordField, isRangeField } from '$lib/utils/search';
  import { buildTreeRows, detectTreeField } from '$lib/utils/tree';
  import { buildSubmitData, errorMessage, formatFieldErrors, isFieldRequired, isFieldVisible, normalizeFieldValue, validateFields } from '$lib/utils/form';
  import { formatFieldValue, isColorField, isFileField, isImageField, rawFieldValue, resolveFieldLink } from '$lib/utils/format';
  import { findModelKey, readRowId, resolveFieldModelKey } from '$lib/utils/modelField';
  import { registerAiFillTarget } from '$lib/utils/aiFormBridge';
  import { resetAiPageContext, setAiPageContext } from '$lib/utils/aiContext';

  /** /meta 下发的页面设置（共享包类型未覆盖树形/开发字段） */
  interface PageSettingExt {
    isReadOnly?: boolean;
    enableNavbar?: boolean;
    enableToolbar?: boolean;
    enableAdd?: boolean;
    enableSelect?: boolean;
    enableFooter?: boolean;
    enableTableDoubleClick?: boolean;
    tree?: boolean;
    develop?: boolean;
    isSystem?: boolean;
  }

  interface FlatRow {
    row: Record<string, unknown>;
    depth: number;
    key: string;
    hasChildren: boolean;
  }

  const typePath = $derived('/' + ((page.params.type as string) || ''));
  const perms = $derived(getMenuPermission(typePath));
  const isSystemAdmin = $derived(!!$user?.isSystemAdmin);

  // 字段
  let listFields: DataField[] = $state([]);
  let addFields: DataField[] = $state([]);
  let editFields: DataField[] = $state([]);
  let detailFields: DataField[] = $state([]);
  let searchFields: DataField[] = $state([]);
  let toolbarItems: ToolbarItem[] = $state([]);
  let setting: PageSettingExt = $state({});
  let pkField = $state('Id');
  let entityTitle = $state('');

  let columnPrefs: ColumnPrefs = $state({ hidden: [], order: [] });
  let treeField = $state<string | undefined>(undefined);
  let expanded: Set<string> = $state(new Set());

  // 数据
  let data: any[] = $state([]);
  let statData: Record<string, unknown> | null = $state(null);
  let total = $state(0);
  let pageIndex = $state(1);
  let pageSize = $state(20);
  let sortField = $state('');
  let sortDesc = $state(false);
  let loading = $state(false);
  let initializing = $state(true);
  let metaError = $state('');
  let dataError = $state('');

  // 搜索
  let searchForm: Record<string, any> = $state({});
  let showAllSearch = $state(false);

  // 视图
  let viewMode = $state<'table' | 'chart'>('table');
  let chartList: Record<string, unknown>[] = $state([]);
  let chartEls: HTMLDivElement[] = [];
  let chartInstances: any[] = [];

  // 选中
  let selectedIds: Set<string | number> = $state(new Set());

  // 对话框
  let showForm = $state(false);
  let showDetail = $state(false);
  let showDeleteConfirm = $state(false);
  let showBatchConfirm = $state(false);
  let showDevelopConfirm = $state(false);
  let showToolbarConfirm = $state(false);
  let deleteTargetId = $state<string | number | null>(null);
  let formData: Record<string, any> = $state({});
  let formErrors: Record<string, string> = $state({});
  let formError = $state('');
  let detailData: Record<string, any> = $state({});
  let isEdit = $state(false);
  let formRecordId = $state<string | number | undefined>(undefined);
  let submitting = $state(false);
  let developAction = $state('');
  let pendingToolbar: ToolbarItem | null = $state(null);
  let actionInput: HTMLInputElement | null = $state(null);

  // 配置页
  let configMode = $state(false);
  let configFields: DataField[] = $state([]);
  let configTitle = $state('');
  let configData: Record<string, any> = $state({});
  let configLoading = $state(false);
  let configSaving = $state(false);
  let configError = $state('');

  // 权限
  const isReadOnly = $derived(setting.isReadOnly === true);
  const canAdd = $derived(!isReadOnly && (isSystemAdmin || Auth.ADD.toString() in perms) && setting.enableAdd !== false);
  const canEdit = $derived(!isReadOnly && (isSystemAdmin || Auth.EDIT.toString() in perms));
  const canDelete = $derived(!isReadOnly && (isSystemAdmin || Auth.DELETE.toString() in perms));
  const canExport = $derived((isSystemAdmin || Auth.EXPORT.toString() in perms) && setting.enableToolbar !== false);
  const canImport = $derived((isSystemAdmin || Auth.IMPORT.toString() in perms) && setting.enableToolbar !== false);
  const canDevelop = $derived(!!setting.develop && (!!setting.isSystem || isSystemAdmin));
  const selectable = $derived(setting.enableSelect !== false);
  const showFooter = $derived(setting.enableFooter !== false);
  const showSearch = $derived(setting.enableNavbar !== false && searchFields.length > 0);

  const displayFields = $derived(applyColumnPrefs(listFields, columnPrefs).filter((field) => field.visible !== false));

  /** 表格最小宽度：固定列按实际宽度，自适应列按 140px 估算，末尾预留操作列 */
  const tableMinWidth = $derived(
    displayFields.reduce((sum, field) => sum + (resolveColumnWidth(field) ?? 140), 0) + (selectable ? 40 : 0) + 200,
  );

  const formFields = $derived(isEdit ? (editFields.length ? editFields : addFields) : (addFields.length ? addFields : editFields));
  const visibleFormFields = $derived(
    formFields.filter((field) => isFieldVisible(field, formData) && (isEdit || !field.primaryKey)),
  );
  const formGroups = $derived.by(() => {
    const map = new Map<string, DataField[]>();
    for (const field of visibleFormFields) {
      const category = field.category || '基本信息';
      if (!map.has(category)) map.set(category, []);
      map.get(category)!.push(field);
    }
    return Array.from(map.entries()).map(([category, fields]) => ({ category, fields }));
  });

  const detailDisplayFields = $derived(detailFields.length ? detailFields : listFields);

  const treeRows = $derived.by(() => (treeField ? buildTreeRows(data, pkField, treeField) : []));
  const displayRows = $derived.by<FlatRow[]>(() => {
    if (!treeField) {
      return data.map((row) => ({ row, depth: 0, key: String(readRowId(row) ?? ''), hasChildren: false }));
    }
    const out: FlatRow[] = [];
    const walk = (nodes: Record<string, unknown>[], depth: number) => {
      for (const node of nodes) {
        const key = String(readRowId(node) ?? '');
        const children = (node as { children?: Record<string, unknown>[] }).children ?? [];
        out.push({ row: node, depth, key, hasChildren: children.length > 0 });
        if (expanded.has(key)) walk(children, depth + 1);
      }
    };
    walk(treeRows, 0);
    return out;
  });

  const allSelected = $derived(displayRows.length > 0 && displayRows.every((item) => selectedIds.has(readRowId(item.row) as string | number)));

  const totalPages = $derived(treeField ? 1 : Math.ceil(total / pageSize) || 1);
  const pageNumbers = $derived.by(() => {
    const count = Math.min(totalPages, 7);
    let start = Math.max(1, pageIndex - 3);
    if (start + count - 1 > totalPages) start = Math.max(1, totalPages - count + 1);
    return Array.from({ length: count }, (_, i) => start + i);
  });

  /** 字段在模型里的读写键：映射字段落到关联键，并兼容 camelCase/PascalCase */
  function formKeyOf(field: DataField): string {
    return resolveModelKey(field, formData);
  }

  function isWideField(field: DataField): boolean {
    const itemType = (field.itemType ?? '').toLowerCase();
    return ['textarea', 'html', 'markdown', 'json', 'richtext', 'code'].includes(itemType) || ((field.length ?? 0) >= 300);
  }

  /** 字段说明。后端常把显示名直接放进描述，与标签相同时不再重复展示 */
  function fieldHint(field: DataField): string {
    const text = (field.description || '').trim();
    const label = (field.displayName || field.name || '').trim();
    return text && text !== label && text !== field.name ? text : '';
  }

  function rowKeyOf(row: Record<string, unknown>): string | number | undefined {
    return readRowId(row) ?? (getFieldValue(row, pkField) as string | number | undefined);
  }

  function currentQuery(): Record<string, unknown> {
    return buildSearchParams(searchFields, searchForm);
  }

  function applyAiContext(patch: Parameters<typeof setAiPageContext>[0]) {
    setAiPageContext({ query: currentQuery(), ...patch });
  }

  // ── 元数据 ──
  async function loadMeta() {
    initializing = true;
    metaError = '';
    configMode = false;
    dataError = '';
    try {
      const res = await getApi().page.getPage(typePath);
      const meta = res?.data as Record<string, any> | undefined;
      if (!meta) {
        metaError = '页面元数据不可用，当前皮肤暂不支持该页面';
        return;
      }
      const isConfig = !Array.isArray(meta.list) && !!((meta.editForm?.length ?? 0) || (meta.addForm?.length ?? 0));
      if (isConfig) {
        configMode = true;
        configFields = meta.editForm?.length ? meta.editForm : meta.addForm ?? [];
        configTitle = meta.entity?.displayName || meta.entity?.name || '系统配置';
        setting = (meta.setting ?? {}) as PageSettingExt;
        applyAiContext({ page: 'form', mode: 'edit', id: 0 });
        await loadConfigData();
        return;
      }
      if (!Array.isArray(meta.list)) {
        metaError = '页面元数据不完整，当前皮肤暂不支持该页面';
        return;
      }

      const metaSetting = (meta.setting ?? {}) as PageSettingExt;
      setting = metaSetting;
      pkField = meta.entity?.primaryKey || 'Id';
      entityTitle = meta.entity?.displayName || meta.entity?.name || '';
      listFields = meta.list ?? [];
      addFields = meta.addForm ?? meta.editForm ?? [];
      editFields = meta.editForm ?? meta.addForm ?? [];
      detailFields = meta.detail ?? [];
      searchFields = meta.search ?? [];
      toolbarItems = (meta.toolbar ?? []) as ToolbarItem[];

      columnPrefs = loadColumnPrefs(typePath);
      treeField = metaSetting.tree ? detectTreeField(listFields, pkField) : undefined;
      if (treeField) {
        expanded = new Set(collectExpandableKeys());
        pageSize = 1000;
      }
      resetAiPageContext();
      await Promise.all([loadData(), loadChartData()]);
    } catch (e) {
      metaError = `页面元数据加载失败：${errorMessage(e)}`;
    } finally {
      initializing = false;
    }
  }

  function collectExpandableKeys(): string[] {
    const keys: string[] = [];
    const walk = (nodes: Record<string, unknown>[]) => {
      for (const node of nodes) {
        const children = (node as { children?: Record<string, unknown>[] }).children ?? [];
        if (children.length) {
          keys.push(String(readRowId(node) ?? ''));
          walk(children);
        }
      }
    };
    walk(buildTreeRows(data, pkField, treeField || ''));
    return keys;
  }

  // ── 数据 ──
  async function loadData() {
    if (configMode) return;
    loading = true;
    dataError = '';
    selectedIds = new Set();
    try {
      const params: Record<string, unknown> = { pageIndex: pageIndex - 1, pageSize };
      if (sortField && !treeField) {
        params.sort = sortField;
        params.desc = sortDesc;
      }
      Object.assign(params, currentQuery());
      const res = await getApi().page.getList(typePath, params);
      data = (res?.data as any[]) ?? [];
      statData = (res as any)?.stat ?? null;
      total = (res as any)?.page?.totalCount ?? (treeField ? data.length : 0);
      if (treeField) expanded = new Set(collectExpandableKeys());
      applyAiContext({ page: 'list', mode: 'add', id: 0 });
    } catch (e: any) {
      data = [];
      statData = null;
      total = 0;
      dataError = e?.response?.status === 403 ? '没有查看权限' : errorMessage(e, '数据加载失败');
    } finally {
      loading = false;
    }
  }

  async function loadChartData() {
    if (configMode) return;
    try {
      const res = await getApi().page.getChartData(typePath);
      chartList = Array.isArray(res?.data) ? (res?.data as Record<string, unknown>[]) : [];
    } catch {
      chartList = [];
    }
  }

  // ── 配置页 ──
  async function loadConfigData() {
    configLoading = true;
    configError = '';
    try {
      const res = await getApi().page.getList(typePath, {});
      const raw = res?.data;
      const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      const next: Record<string, any> = {};
      for (const field of configFields) {
        const sourceKey = resolveModelKey(field, source);
        if (sourceKey in source) next[sourceKey] = (source as Record<string, unknown>)[sourceKey];
      }
      configData = next;
    } catch (e) {
      configError = errorMessage(e, '配置加载失败');
    } finally {
      configLoading = false;
    }
  }

  async function saveConfig() {
    configSaving = true;
    configError = '';
    try {
      const payload: Record<string, unknown> = {};
      for (const field of configFields) {
        const key = resolveModelKey(field, configData);
        if (key in configData) payload[field.mapField || field.name] = normalizeFieldValue(field, configData[key]);
      }
      await getApi().client.put(typePath, payload);
      toast.success('保存成功');
      await loadConfigData();
    } catch (e) {
      configError = errorMessage(e, '保存失败');
      toast.error(configError);
    } finally {
      configSaving = false;
    }
  }

  // ── 图表 ──
  function disposeCharts() {
    for (const inst of chartInstances) inst?.dispose();
    chartInstances = [];
  }

  function initCharts() {
    disposeCharts();
    chartList.forEach((option, idx) => {
      const el = chartEls[idx];
      if (!el) return;
      const instance = echarts.init(el);
      instance.setOption(((option as { option?: unknown }).option ?? option) as never);
      chartInstances.push(instance);
    });
  }

  $effect(() => {
    if (viewMode !== 'chart' || chartList.length === 0) return;
    // 等图表容器渲染完成
    requestAnimationFrame(() => initCharts());
  });

  function toggleView() {
    const next = toggleListView(viewMode);
    if (shouldDisposeCharts(next)) disposeCharts();
    viewMode = next;
  }

  function handleResize() {
    for (const inst of chartInstances) inst?.resize();
  }

  // ── 搜索 / 分页 / 排序 ──
  function handleSearch() {
    pageIndex = 1;
    void loadData();
  }

  function resetSearch() {
    searchForm = {};
    showAllSearch = false;
    pageIndex = 1;
    void loadData();
  }

  function goPage(value: number) {
    if (value < 1 || value > totalPages) return;
    pageIndex = value;
    void loadData();
  }

  function changePageSize(event: Event) {
    pageSize = Number((event.currentTarget as HTMLSelectElement).value) || 20;
    pageIndex = 1;
    void loadData();
  }

  function toggleSort(field: DataField) {
    if (treeField) return;
    if (sortField === field.name) {
      if (sortDesc) {
        sortField = '';
        sortDesc = false;
      } else {
        sortDesc = true;
      }
    } else {
      sortField = field.name;
      sortDesc = false;
    }
    pageIndex = 1;
    void loadData();
  }

  // ── 选择 / 树展开 ──
  function toggleAll() {
    if (allSelected) selectedIds = new Set();
    else selectedIds = new Set(displayRows.map((item) => rowKeyOf(item.row)).filter((id): id is string | number => id != null));
  }

  function toggleOne(id: string | number) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selectedIds = next;
  }

  function toggleExpand(key: string) {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    expanded = next;
  }

  // ── 新增 / 编辑 / 详情 ──
  function clearForm() {
    formData = {};
    formErrors = {};
    formError = '';
    formRecordId = undefined;
  }

  function openAdd() {
    isEdit = false;
    clearForm();
    showForm = true;
    applyAiContext({ page: 'form', mode: 'add', id: 0 });
  }

  async function openEdit(row: Record<string, unknown>) {
    isEdit = true;
    clearForm();
    const id = rowKeyOf(row);
    formRecordId = id;
    // 先用行数据回填，再取详情覆盖（详情可能包含列表未下发的字段）
    for (const field of formFields) {
      const sourceKey = resolveModelKey(field, row);
      const value = (row as Record<string, unknown>)[sourceKey];
      if (value !== undefined) formData[formKeyOf(field)] = toFormValue(field, value);
    }
    if (id != null) {
      const pkKey = resolveModelKey({ name: pkField }, formData);
      formData[pkKey] = id;
    }
    showForm = true;
    applyAiContext({ page: 'form', mode: 'edit', id: id ?? 0 });
    if (id == null) return;
    try {
      const res = await getApi().page.getDetail(typePath, id);
      if (res?.data) {
        for (const field of formFields) {
          const sourceKey = resolveModelKey(field, res.data);
          if (sourceKey in (res.data as Record<string, unknown>)) {
            formData[formKeyOf(field)] = toFormValue(field, (res.data as Record<string, unknown>)[sourceKey]);
          }
        }
      }
    } catch {
      /* 详情失败时保留行数据回填 */
    }
  }

  function toFormValue(field: DataField, value: unknown): unknown {
    if (value === null || value === undefined) return value;
    const type = (field.typeName ?? '').toLowerCase();
    if (type === 'datetime' || type === 'datetimeoffset') return formatDateTimeValue(value, true);
    if (type === 'date') return formatDateTimeValue(value, false);
    return value;
  }

  function formatDateTimeValue(value: unknown, withTime: boolean): string {
    const text = String(value).trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
    if (!match) return text;
    const date = `${match[1]}-${match[2]}-${match[3]}`;
    return withTime ? `${date} ${match[4] ?? '00'}:${match[5] ?? '00'}:${match[6] ?? '00'}` : date;
  }

  async function openDetail(row: Record<string, unknown>) {
    detailData = { ...row };
    showDetail = true;
    const id = rowKeyOf(row);
    applyAiContext({ page: 'detail', mode: 'edit', id: id ?? 0 });
    if (id == null) return;
    try {
      const res = await getApi().page.getDetail(typePath, id);
      if (res?.data) detailData = { ...detailData, ...(res.data as Record<string, any>) };
    } catch {
      /* 详情接口失败时保留行数据 */
    }
  }

  function closeForm() {
    showForm = false;
    applyAiContext({ page: 'list', mode: 'add', id: 0 });
  }

  function closeDetail() {
    showDetail = false;
    applyAiContext({ page: 'list', mode: 'add', id: 0 });
  }

  function onRowDblclick(row: Record<string, unknown>) {
    if (setting.enableTableDoubleClick === false) return;
    if (canEdit) void openEdit(row);
    else void openDetail(row);
  }

  async function handleSave() {
    formError = '';
    formErrors = {};
    const errors = validateFields(formFields, formData);
    if (errors.length) {
      for (const item of errors) formErrors[item.field] = item.message;
      formError = formatFieldErrors(errors);
      return;
    }
    submitting = true;
    try {
      const payload = buildSubmitData(formFields, formData, pkField, isEdit);
      if (isEdit) await getApi().page.update(typePath, payload);
      else await getApi().page.add(typePath, payload);
      toast.success(isEdit ? '编辑成功' : '新增成功');
      showForm = false;
      applyAiContext({ page: 'list', mode: 'add', id: 0 });
      await loadData();
    } catch (e: any) {
      const fieldErrors = e?.fieldErrors as Array<{ field: string; message: string }> | undefined;
      if (fieldErrors?.length) {
        for (const item of fieldErrors) formErrors[item.field] = item.message;
      }
      formError = errorMessage(e, '操作失败');
      toast.error(formError);
    } finally {
      submitting = false;
    }
  }

  // ── 删除 / 恢复 ──
  const softDeleteField = $derived(
    listFields.find((field) => ['deleted', 'isdeleted'].includes((field.name ?? '').toLowerCase()))?.name,
  );

  function isDeletedRow(row: Record<string, unknown>): boolean {
    if (!softDeleteField) return false;
    const value = getFieldValue(row, softDeleteField);
    return value === true || value === 1 || value === '1' || value === 'True' || value === 'true';
  }

  function confirmDelete(row: Record<string, unknown>) {
    deleteTargetId = rowKeyOf(row) ?? null;
    showDeleteConfirm = true;
  }

  async function handleDelete() {
    if (deleteTargetId == null) return;
    try {
      await getApi().page.remove(typePath, deleteTargetId);
      toast.success('删除成功');
      showDeleteConfirm = false;
      deleteTargetId = null;
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, '删除失败'));
    }
  }

  async function handleRestore(row: Record<string, unknown>) {
    const id = rowKeyOf(row);
    if (id == null) return;
    try {
      await getApi().page.restore(typePath, id);
      toast.success('恢复成功');
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, '恢复失败'));
    }
  }

  async function handleBatchDelete() {
    if (selectedIds.size === 0) return;
    try {
      await getApi().page.deleteSelect(typePath, [...selectedIds]);
      toast.success('批量删除成功');
      selectedIds = new Set();
      showBatchConfirm = false;
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, '批量删除失败'));
    }
  }

  // ── 导出 / 导入 / 开发 / 自定义工具栏 ──
  function handleExport(format: string) {
    if (!format) return;
    window.open(getApi().page.getExportUrl(typePath, format), '_blank');
  }

  async function handleImport(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const res = await getApi().page.importFile(typePath, file);
      toast.success(res?.message || '导入成功');
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, '导入失败'));
    }
  }

  const developLabels: Record<string, string> = {
    Backup: '备份数据',
    BackupAndExport: '备份并导出',
    Restore: '还原备份',
    Clear: '清空数据表',
  };

  function askDevelop(action: string) {
    developAction = action;
    showDevelopConfirm = true;
  }

  async function runDevelop() {
    if (!developAction) return;
    try {
      const res = await getApi().client.get(`${typePath}/Develop`, { params: { act: developAction } });
      toast.success((res?.data as { message?: string } | undefined)?.message || '操作成功');
      showDevelopConfirm = false;
      if (developAction !== 'Backup') await loadData();
    } catch (e) {
      toast.error(errorMessage(e, '操作失败'));
    }
  }

  function toolbarKind(item: ToolbarItem): 'link' | 'upload' | 'action' {
    if (item.kind === 'link') return 'link';
    if (item.kind === 'upload') return 'upload';
    return 'action';
  }

  function runToolbarItem(item: ToolbarItem) {
    if (item.requiresSelection && selectedIds.size === 0) {
      toast.warning('请先选择数据');
      return;
    }
    if (item.confirm) {
      pendingToolbar = item;
      showToolbarConfirm = true;
      return;
    }
    void execToolbarItem(item);
  }

  async function execToolbarItem(item: ToolbarItem) {
    const kind = toolbarKind(item);
    if (kind === 'link') {
      const url = item.url ?? '';
      const query = item.appendQuery ? new URLSearchParams(currentQuery() as never).toString() : '';
      const target = url + (query ? (url.includes('?') ? '&' : '?') + query : '');
      window.open(target, item.target || '_self');
      return;
    }
    if (kind === 'upload') {
      pendingToolbar = item;
      actionInput?.click();
      return;
    }
    const params: Record<string, unknown> = {};
    for (const name of item.include ?? []) {
      if (name.toLowerCase() === 'keys') params.keys = [...selectedIds].join(',');
      else params[name] = (searchForm as Record<string, unknown>)[name] ?? currentQuery()[name];
    }
    const method = (item.method || 'GET').toUpperCase();
    try {
      await getApi().client.request({
        url: `${typePath}/${item.action}`,
        method,
        params: method === 'GET' ? params : undefined,
        data: method === 'GET' ? undefined : params,
      });
      toast.success('操作成功');
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, '操作失败'));
    } finally {
      showToolbarConfirm = false;
      pendingToolbar = null;
    }
  }

  async function onActionFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const item = pendingToolbar;
    pendingToolbar = null;
    if (!file || !item) return;
    const body = new FormData();
    body.append('file', file);
    try {
      await getApi().client.request({
        url: `${typePath}/${item.action}`,
        method: 'POST',
        data: body,
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('上传成功');
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, '上传失败'));
    }
  }

  // ── 单元格渲染 ──
  function cellText(row: Record<string, unknown>, field: DataField): string {
    return formatFieldValue(field, rawFieldValue(row, field));
  }

  function cellLink(row: Record<string, unknown>, field: DataField) {
    return resolveFieldLink(field, row);
  }

  function statValue(field: DataField): string {
    if (!statData) return '';
    const value = rawFieldValue(statData, field);
    if (value === null || value === undefined || value === '') return '';
    return formatFieldValue(field, value);
  }

  // ── 搜索控件辅助 ──
  function searchWidget(field: DataField): string {
    return resolveWidget(field).widget;
  }

  function searchOptions(field: DataField): { value: string; label: string }[] {
    const ds = (field.dataSource ?? {}) as Record<string, string>;
    return Object.entries(ds).map(([value, label]) => ({ value, label }));
  }

  function searchVisible(fields: DataField[]): DataField[] {
    if (showAllSearch) return fields;
    const keyword = fields.filter(isKeywordField);
    const rest = fields.filter((field) => !isKeywordField(field)).slice(0, 3);
    return [...keyword, ...rest];
  }

  // ── AI 填表 ──
  function applyAiValues(values: Record<string, unknown>): boolean {
    if (configMode) {
      for (const [name, value] of Object.entries(values)) {
        const field = configFields.find((item) => item.name.toLowerCase() === name.toLowerCase());
        if (field) configData[formKeyOf(field)] = value;
      }
      return true;
    }
    if (!showForm) {
      if (!canAdd) return false;
      openAdd();
    }
    for (const [name, value] of Object.entries(values)) {
      const field = formFields.find(
        (item) => item.name.toLowerCase() === name.toLowerCase() || (item.mapField || '').toLowerCase() === name.toLowerCase(),
      );
      if (field) {
        // 映射键为数值时只接受数字，避免把显示名写进数值输入框
        if (resolveWidget(field).widget === 'mapInput' && value !== '' && value != null && Number.isNaN(Number(value))) continue;
        formData[formKeyOf(field)] = toFormValue(field, value);
      } else {
        formData[findModelKey(formData, name) ?? name] = value;
      }
    }
    return true;
  }

  let unregisterAiFill: (() => void) | null = null;

  // ── 生命周期 ──
  $effect(() => {
    void typePath;
    pageIndex = 1;
    sortField = '';
    sortDesc = false;
    searchForm = {};
    viewMode = 'table';
    data = [];
    statData = null;
    listFields = [];
    addFields = [];
    editFields = [];
    detailFields = [];
    searchFields = [];
    toolbarItems = [];
    treeField = undefined;
    disposeCharts();
    void loadMeta();
  });

  onMount(() => {
    unregisterAiFill = registerAiFillTarget(applyAiValues);
    window.addEventListener('resize', handleResize);
  });

  onDestroy(() => {
    unregisterAiFill?.();
    window.removeEventListener('resize', handleResize);
    disposeCharts();
  });
</script>

<svelte:head>
  <title>{entityTitle || configTitle || '数据列表'} - {$siteTitle}</title>
</svelte:head>

{#if initializing}
  <div class="py-16 text-center text-sm" style="color: var(--text-secondary)">页面加载中…</div>
{:else if metaError}
  <div class="card p-6 text-center">
    <p class="text-base font-semibold">页面暂不支持</p>
    <p class="mt-2 text-sm" style="color: var(--text-secondary)">{metaError}</p>
  </div>
{:else if configMode}
  <!-- 配置页：ConfigController / ObjectController，无列表，仅字段表单 -->
  <div class="card">
    <div class="mb-4 flex items-center justify-between">
      <h2 class="text-lg font-bold">{configTitle}</h2>
      {#if isSystemAdmin || Auth.EDIT.toString() in perms || Object.keys(perms).length === 0}
        <button class="btn btn-primary btn-sm" disabled={configSaving || configLoading} onclick={saveConfig}>{configSaving ? '保存中...' : '保存'}</button>
      {/if}
    </div>
    {#if configError}
      <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{configError}</div>
    {/if}
    {#if configLoading}
      <p class="py-8 text-center text-sm" style="color: var(--text-secondary)">配置加载中…</p>
    {:else}
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {#each configFields as field}
          <div class={isWideField(field) ? 'sm:col-span-2' : ''}>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">{field.displayName || field.name}</label>
            <FieldInput field={field} bind:value={configData[formKeyOf(field)]} />
            {#if fieldHint(field)}
              <p class="mt-1 text-xs" style="color: var(--text-secondary)">{fieldHint(field)}</p>
            {/if}
          </div>
        {/each}
      </div>
      <div class="mt-4">
        <button class="btn btn-outline btn-sm" disabled={configLoading} onclick={loadConfigData}>重置</button>
      </div>
    {/if}
  </div>
{:else}
  <!-- 搜索区 -->
  {#if showSearch}
    <div class="card mb-3 p-3">
      <div class="flex flex-wrap items-end gap-3">
        {#each searchVisible(searchFields) as field}
          <div class="min-w-40">
            <label class="mb-1 block text-xs" style="color: var(--text-secondary)">{field.displayName || field.name}</label>
            {#if isRangeField(field)}
              <div class="flex gap-1">
                <input
                  class="input"
                  type={searchWidget(field) === 'datetime' ? 'datetime-local' : 'date'}
                  bind:value={searchForm[field.name]}
                  data-testid="search-{field.name}"
                />
                <input
                  class="input"
                  type={searchWidget(field) === 'datetime' ? 'datetime-local' : 'date'}
                  bind:value={searchForm[field.end]}
                  data-testid="search-{field.end}"
                />
              </div>
            {:else if searchOptions(field).length}
              <select class="input" bind:value={searchForm[field.name]} data-testid="search-{field.name}">
                <option value="">全部</option>
                {#each searchOptions(field) as opt}
                  <option value={opt.value}>{opt.label}</option>
                {/each}
              </select>
            {:else if field.typeName === 'Boolean' || searchWidget(field) === 'switch'}
              <select class="input" bind:value={searchForm[field.name]} data-testid="search-{field.name}">
                <option value="">全部</option>
                <option value="true">是</option>
                <option value="false">否</option>
              </select>
            {:else if isKeywordField(field)}
              <input class="input" type="text" bind:value={searchForm[field.name]} placeholder="请输入关键字" onkeydown={(e) => e.key === 'Enter' && handleSearch()} data-testid="search-keyword" />
            {:else}
              <input class="input" type={searchWidget(field) === 'number' ? 'number' : 'text'} bind:value={searchForm[field.name]} placeholder="请输入{field.displayName || field.name}" onkeydown={(e) => e.key === 'Enter' && handleSearch()} data-testid="search-{field.name}" />
            {/if}
          </div>
        {/each}
        <div class="flex gap-2">
          <button class="btn btn-primary btn-sm" onclick={handleSearch}>搜索</button>
          <button class="btn btn-outline btn-sm" onclick={resetSearch}>重置</button>
          {#if searchFields.length > 4}
            <button class="btn btn-outline btn-sm" onclick={() => (showAllSearch = !showAllSearch)}>{showAllSearch ? '收起' : '高级'}</button>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  {#if dataError}
    <div role="alert" class="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-700">{dataError}</div>
  {/if}

  <!-- 工具栏 -->
  <div class="mb-3 flex flex-wrap items-center gap-2">
    {#if canAdd}
      <button class="btn btn-primary btn-sm" onclick={openAdd} data-testid="add-button">新增</button>
    {/if}
    {#if canDelete && selectable}
      <button class="btn btn-danger btn-sm" disabled={selectedIds.size === 0} onclick={() => (showBatchConfirm = true)}>
        批量删除({selectedIds.size})
      </button>
    {/if}
    <button class="btn btn-outline btn-sm" onclick={() => loadData()}>刷新</button>
    <button class="btn btn-outline btn-sm" onclick={toggleView} data-testid="view-toggle">{viewMode === 'table' ? '图表' : '表格'}</button>
    {#if listFields.length}
      <ColumnSetting fields={listFields} prefs={columnPrefs} onChange={(prefs) => { columnPrefs = prefs; saveColumnPrefs(typePath, prefs); }} />
    {/if}
    {#if canDevelop}
      <div class="relative">
        <button class="btn btn-outline btn-sm" style="border-color: #f59e0b; color: #b45309" data-testid="develop-menu">高级 ▾</button>
        <div class="mt-1 flex flex-wrap gap-1">
          {#each Object.entries(developLabels) as [action, label]}
            <button type="button" class="rounded border px-2 py-1 text-xs" style="border-color: var(--border)" onclick={() => askDevelop(action)}>{label}</button>
          {/each}
        </div>
      </div>
    {/if}

    <div class="flex-1"></div>

    {#each toolbarItems as item}
      <button
        class="btn btn-outline btn-sm"
        disabled={item.requiresSelection && selectedIds.size === 0}
        onclick={() => runToolbarItem(item)}
      >{item.displayName || item.name}</button>
    {/each}
    {#if canExport}
      <select class="input w-32" onchange={(e) => { handleExport((e.currentTarget as HTMLSelectElement).value); (e.currentTarget as HTMLSelectElement).value = ''; }} data-testid="export-select">
        <option value="">导出…</option>
        {#each EXPORT_FORMATS as format}
          <option value={format.key}>{format.label}</option>
        {/each}
      </select>
    {/if}
    {#if canImport}
      <label class="btn btn-outline btn-sm cursor-pointer">
        导入
        <input type="file" accept=".csv,.xls,.xlsx,.json,.xml,.zip" class="hidden" onchange={handleImport} />
      </label>
    {/if}
    <input bind:this={actionInput} type="file" class="hidden" onchange={onActionFile} />
  </div>

  <!-- 图表视图 -->
  {#if viewMode === 'chart'}
    <div class="card">
      {#if chartList.length}
        {#each chartList as _, idx}
          <div bind:this={chartEls[idx]} style="width: 100%; height: 380px;" data-testid="chart-item"></div>
        {/each}
      {:else}
        <p class="py-16 text-center text-sm" style="color: var(--text-secondary)">暂无图表</p>
      {/if}
    </div>
  {:else}
    <!-- 数据表格 -->
    <div class="card overflow-auto p-0">
      <table class="w-full text-sm" style="min-width: {tableMinWidth}px" data-testid="data-table">
        <thead>
          <tr class="border-b" style="border-color: var(--border); background: var(--bg-secondary)">
            {#if canDelete && selectable}
              <th class="w-10 px-3 py-3"><input type="checkbox" checked={allSelected} onchange={toggleAll} aria-label="全选" /></th>
            {/if}
            {#each displayFields as field}
              <th
                class="px-3 py-3 font-medium"
                style="color: var(--text-secondary); width: {resolveColumnWidth(field) ?? 'auto'}; text-align: {resolveColumnAlign(field)}"
                aria-sort={sortField === field.name ? (sortDesc ? 'descending' : 'ascending') : 'none'}
              >
                <button type="button" class="inline-flex items-center gap-1" onclick={() => toggleSort(field)}>
                  {field.header || field.displayName || field.name}
                  {#if sortField === field.name}<span class="text-xs">{sortDesc ? '▼' : '▲'}</span>{/if}
                </button>
              </th>
            {/each}
            <th class="px-3 py-3 text-left font-medium" style="color: var(--text-secondary); width: 190px">操作</th>
          </tr>
        </thead>
        <tbody>
          {#if loading}
            <tr><td colspan={displayFields.length + 2} class="py-8 text-center" style="color: var(--text-secondary)">加载中…</td></tr>
          {:else if displayRows.length === 0}
            <tr><td colspan={displayFields.length + 2} class="py-8 text-center" style="color: var(--text-secondary)">暂无数据</td></tr>
          {:else}
            {#each displayRows as item (item.key)}
              <tr class="border-b hover:bg-gray-50 dark:hover:bg-gray-800/50" style="border-color: var(--border)" ondblclick={() => onRowDblclick(item.row)} data-row-key={item.key}>
                {#if canDelete && selectable}
                  <td class="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(rowKeyOf(item.row) as string | number)}
                      onchange={() => toggleOne(rowKeyOf(item.row) as string | number)}
                      aria-label="选择行"
                    />
                  </td>
                {/if}
                {#each displayFields as field, columnIndex}
                  <td class="px-3 py-2.5" style="text-align: {resolveColumnAlign(field)}">
                    {#if treeField && columnIndex === 0}
                      <span class="inline-flex items-center gap-1" style="padding-left: {item.depth * 16}px">
                        {#if item.hasChildren}
                          <button type="button" class="w-4 text-xs" aria-label="展开/折叠" onclick={() => toggleExpand(item.key)}>{expanded.has(item.key) ? '▾' : '▸'}</button>
                        {:else}
                          <span class="w-4"></span>
                        {/if}
                      </span>
                    {/if}
                    {#if cellLink(item.row, field)}
                      <a href={cellLink(item.row, field)!.href} target={cellLink(item.row, field)!.target} rel="noopener noreferrer" class="text-indigo-600 hover:underline">{cellLink(item.row, field)!.text || '-'}</a>
                    {:else if isImageField(field) && rawFieldValue(item.row, field)}
                      <img src={String(rawFieldValue(item.row, field))} alt="" class="inline-block h-8 w-8 rounded object-cover" />
                    {:else if isFileField(field) && rawFieldValue(item.row, field)}
                      <a class="text-indigo-600 hover:underline" href={String(rawFieldValue(item.row, field))} target="_blank" rel="noopener noreferrer">下载</a>
                    {:else if isColorField(field) && rawFieldValue(item.row, field)}
                      <span class="inline-flex items-center gap-1">
                        <span class="inline-block h-3.5 w-3.5 rounded border" style="background: {String(rawFieldValue(item.row, field))}; border-color: var(--border)"></span>
                        {cellText(item.row, field)}
                      </span>
                    {:else}
                      {cellText(item.row, field) || '-'}
                    {/if}
                  </td>
                {/each}
                <td class="px-3 py-2.5">
                  <div class="flex gap-2">
                    <button class="text-xs text-indigo-600 hover:underline" onclick={() => openDetail(item.row)}>详情</button>
                    {#if canEdit}
                      <button class="text-xs text-indigo-600 hover:underline" onclick={() => openEdit(item.row)}>编辑</button>
                    {/if}
                    {#if canDelete && isDeletedRow(item.row)}
                      <button class="text-xs text-emerald-600 hover:underline" onclick={() => handleRestore(item.row)}>恢复</button>
                    {:else if canDelete}
                      <button class="text-xs text-red-600 hover:underline" onclick={() => confirmDelete(item.row)}>删除</button>
                    {/if}
                  </div>
                </td>
              </tr>
            {/each}
            {#if showFooter && statData}
              <tr class="border-t font-bold" style="border-color: var(--border); background: var(--bg-secondary)">
                <td class="px-3 py-2.5">{canDelete && selectable ? '' : ''}</td>
                {#each displayFields as field, index}
                  <td class="px-3 py-2.5">{index === 0 ? '合计' : statValue(field)}</td>
                {/each}
                <td class="px-3 py-2.5"></td>
              </tr>
            {/if}
          {/if}
        </tbody>
      </table>
    </div>

    <!-- 分页 -->
    {#if !treeField}
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2 text-sm" style="color: var(--text-secondary)">
          <span>共 {total} 条</span>
          <select class="rounded border bg-transparent px-1 py-1 text-xs" style="border-color: var(--border)" value={pageSize} onchange={changePageSize}>
            {#each [10, 20, 50, 100] as size}
              <option value={size}>{size} 条/页</option>
            {/each}
          </select>
        </div>
        <div class="flex gap-1">
          <button class="btn btn-outline btn-sm" disabled={pageIndex <= 1} onclick={() => goPage(pageIndex - 1)}>上一页</button>
          {#each pageNumbers as p}
            <button class="btn btn-sm" class:btn-primary={p === pageIndex} class:btn-outline={p !== pageIndex} onclick={() => goPage(p)}>{p}</button>
          {/each}
          <button class="btn btn-outline btn-sm" disabled={pageIndex >= totalPages} onclick={() => goPage(pageIndex + 1)}>下一页</button>
        </div>
      </div>
    {/if}
  {/if}
{/if}

<!-- 新增 / 编辑弹窗 -->
{#if showForm}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onclick={(e) => { if (e.target === e.currentTarget) closeForm(); }}>
    <div class="card m-4 max-h-[85vh] w-full max-w-2xl overflow-auto" data-testid="form-modal">
      <h3 class="mb-4 text-lg font-bold">{isEdit ? '编辑' : '新增'}</h3>
      {#if formError}
        <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{formError}</div>
      {/if}
      <div class="space-y-4">
        {#each formGroups as group}
          {#if formGroups.length > 1}
            <div class="border-b pb-1 text-sm font-semibold" style="border-color: var(--border); color: var(--text-secondary)">{group.category}</div>
          {/if}
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {#each group.fields as field}
              <div class={isWideField(field) ? 'sm:col-span-2' : ''}>
                <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">
                  {field.displayName || field.name}
                  {#if isFieldRequired(field, formData)}<span class="text-red-500">*</span>{/if}
                </label>
                <FieldInput field={field} bind:value={formData[formKeyOf(field)]} />
                {#if formErrors[field.name]}
                  <p class="mt-1 text-xs text-red-600" role="alert">{formErrors[field.name]}</p>
                {:else if fieldHint(field)}
                  <p class="mt-1 text-xs" style="color: var(--text-secondary)">{fieldHint(field)}</p>
                {/if}
              </div>
            {/each}
          </div>
        {/each}
      </div>
      <div class="mt-6 flex justify-end gap-3">
        <button class="btn btn-outline" onclick={closeForm}>取消</button>
        <button class="btn btn-primary" disabled={submitting} onclick={handleSave} data-testid="form-save">{submitting ? '保存中...' : '保存'}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 详情弹窗 -->
{#if showDetail}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onclick={(e) => { if (e.target === e.currentTarget) closeDetail(); }}>
    <div class="card m-4 max-h-[85vh] w-full max-w-2xl overflow-auto" data-testid="detail-modal">
      <h3 class="mb-4 text-lg font-bold">详情</h3>
      <dl class="space-y-2">
        {#each detailDisplayFields as field}
          <div class="flex gap-3 border-b py-1.5 text-sm" style="border-color: var(--border)">
            <dt class="w-32 flex-shrink-0" style="color: var(--text-secondary)">{field.displayName || field.name}</dt>
            <dd class="flex-1 break-all">
              {#if cellLink(detailData, field)}
                <a class="text-indigo-600 hover:underline" href={cellLink(detailData, field)!.href} target={cellLink(detailData, field)!.target} rel="noopener noreferrer">{cellLink(detailData, field)!.text || '-'}</a>
              {:else}
                {cellText(detailData, field) || '-'}
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
      <div class="mt-6 flex justify-end">
        <button class="btn btn-outline" onclick={closeDetail}>关闭</button>
      </div>
    </div>
  </div>
{/if}

<!-- 删除确认 -->
{#if showDeleteConfirm}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">确认删除</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">此操作不可撤销，确定要删除吗？</p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => { showDeleteConfirm = false; deleteTargetId = null; }}>取消</button>
        <button class="btn btn-danger" onclick={handleDelete}>删除</button>
      </div>
    </div>
  </div>
{/if}

<!-- 批量删除确认 -->
{#if showBatchConfirm}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">批量删除</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">确认删除选中的 {selectedIds.size} 条记录？</p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => (showBatchConfirm = false)}>取消</button>
        <button class="btn btn-danger" onclick={handleBatchDelete}>删除</button>
      </div>
    </div>
  </div>
{/if}

<!-- 开发操作确认 -->
{#if showDevelopConfirm}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{developLabels[developAction] || developAction}</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">
        {developAction === 'Clear' ? '将清空当前实体全部数据，且不可恢复，确认继续？' : `确认执行「${developLabels[developAction] || developAction}」？`}
      </p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => (showDevelopConfirm = false)}>取消</button>
        <button class="btn btn-danger" onclick={runDevelop}>确认</button>
      </div>
    </div>
  </div>
{/if}

<!-- 自定义工具栏确认 -->
{#if showToolbarConfirm && pendingToolbar}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{pendingToolbar.displayName || pendingToolbar.name}</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">{pendingToolbar.confirm}</p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => { showToolbarConfirm = false; pendingToolbar = null; }}>取消</button>
        <button class="btn btn-primary" onclick={() => pendingToolbar && execToolbarItem(pendingToolbar)}>确认</button>
      </div>
    </div>
  </div>
{/if}
