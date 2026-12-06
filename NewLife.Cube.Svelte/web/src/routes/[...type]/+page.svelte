<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte';
  import { page } from '$app/state';
  import * as echarts from 'echarts';
  import {
    Auth,
    EXPORT_FORMATS,
    applyFieldPreset,
    getFieldValue,
    getPagePreset,
    resolveColumnAlign,
    resolveColumnWidth,
    resolveModelKey,
    resolveWidget,
    toggleListView,
    shouldDisposeCharts,
    type DataField,
    type PagePreset,
    type ToolbarItem,
  } from '@newlifex/cube';
  import { getApi } from '#lib/api.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import { getMenuPermission, user } from '#lib/stores/user.ts';
  import { toast } from '#lib/stores/toast.ts';
  import FieldInput from '#lib/components/FieldInput.svelte';
  import ColumnSetting from '#lib/components/ColumnSetting.svelte';
  import SearchField from '#lib/components/SearchField.svelte';
  import StatePage from '#lib/components/StatePage.svelte';
  import PageSkeleton from '#lib/components/PageSkeleton.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { applyColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '#lib/utils/prefs.ts';
  import { buildSearchParams, isKeywordField, resolveSearchControl } from '#lib/utils/search.ts';
  import { buildTreeRows, detectTreeField } from '#lib/utils/tree.ts';
  import { buildSubmitData, errorMessage, formatFieldErrors, isFieldRequired, isFieldVisible, normalizeFieldValue, validateFields } from '#lib/utils/form.ts';
  import { formatFieldValue, formatJsonText, isColorField, isFileField, isImageField, isJsonField, rawFieldValue, resolveFieldLink } from '#lib/utils/format.ts';
  import { findModelKey, readRowId, resolveFieldModelKey } from '#lib/utils/modelField.ts';
  import { registerAiFillTarget } from '#lib/utils/aiFormBridge.ts';
  import { resetAiPageContext, setAiPageContext } from '#lib/utils/aiContext.ts';
  import { downloadExport } from '#lib/utils/download.ts';
  import { checkImport, fileExtension, saveBlob } from '#lib/utils/upload.ts';
  import { normalizeImportReport, toImportErrorCsv, type ImportRowError } from '#lib/utils/importResult.ts';
  import { computeClientStat } from '#lib/utils/stat.ts';
  import { sanitizeHtml } from '#lib/utils/sanitize.ts';
  import { renderAiMarkdown } from '#lib/utils/aiMarkdown.ts';
  import { t } from '#lib/utils/i18n.ts';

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
  let pendingRowKey: string | number | null = $state(null);
  let actionInput: HTMLInputElement | null = $state(null);

  // 配置页
  let configMode = $state(false);
  let configFields: DataField[] = $state([]);
  let configTitle = $state('');
  let configData: Record<string, any> = $state({});
  let configLoading = $state(false);
  let configSaving = $state(false);
  let configError = $state('');

  // 删除全部 / 导入结果 / 导出 / 行菜单 / 未保存确认
  let showDeleteAll = $state(false);
  let deleteAllKeyword = $state('');
  let deletingAll = $state(false);
  let exporting = $state(false);
  let importResult = $state<{
    show: boolean;
    name: string;
    format: string;
    ok: boolean;
    message: string;
    total: number;
    success: number;
    invalid: number;
    failed: number;
    errors: ImportRowError[];
  }>({
    show: false,
    name: '',
    format: '',
    ok: false,
    message: '',
    total: 0,
    success: 0,
    invalid: 0,
    failed: 0,
    errors: [],
  });
  let rowMenuKey = $state<string | number | null>(null);
  let showUnsavedConfirm = $state(false);
  let formSnapshot = $state('');
  let showDevelopMenu = $state(false);

  const deleteAllConfirmWord = $derived($t('删除'));

  // 权限
  const isReadOnly = $derived(setting.isReadOnly === true);
  const canAdd = $derived(!isReadOnly && (isSystemAdmin || Auth.ADD.toString() in perms) && setting.enableAdd !== false);
  const canEdit = $derived(!isReadOnly && (isSystemAdmin || Auth.EDIT.toString() in perms));
  const canDelete = $derived(!isReadOnly && (isSystemAdmin || Auth.DELETE.toString() in perms));
  const canExport = $derived((isSystemAdmin || Auth.EXPORT.toString() in perms) && setting.enableToolbar !== false);
  const canImport = $derived((isSystemAdmin || Auth.IMPORT.toString() in perms) && setting.enableToolbar !== false);
  const canDevelop = $derived(!!setting.develop && (!!setting.isSystem || isSystemAdmin));
  const selectable = $derived(setting.enableSelect !== false);
  /** 列表含 Boolean 类型 Enable 字段时才提供批量启用/停用（与后端 enableSelect/disableSelect 前置条件一致） */
  const hasEnableField = $derived(listFields.some((field) => field.name.toLowerCase() === 'enable'));
  const showFooter = $derived(setting.enableFooter !== false);
  const showSearch = $derived(setting.enableNavbar !== false && searchFields.length > 0);
  /** 普通条件与关键字项分开：关键字固定放在动作区，紧邻搜索按钮 */
  const normalSearchFields = $derived(searchFields.filter((field) => !isKeywordField(field)));
  const keywordSearchFields = $derived(searchFields.filter(isKeywordField));

  const displayFields = $derived(applyColumnPrefs(listFields, columnPrefs).filter((field) => field.visible !== false));

  /** 表格最小宽度：固定列按实际宽度，自适应列按 140px 估算，末尾预留操作列 */
  const tableMinWidth = $derived(
    displayFields.reduce((sum, field) => sum + (resolveColumnWidth(field) ?? 140), 0) + (selectable ? 40 : 0) + 200,
  );

  const formFields = $derived(isEdit ? (editFields.length ? editFields : addFields) : (addFields.length ? addFields : editFields));
  const visibleFormFields = $derived(
    formFields.filter((field) => isFieldVisible(field, formData) && (isEdit || !field.primaryKey)),
  );
  /** 按 Category 分组：未分类字段归入默认组并置首，其余分组按首次出现顺序 */
  function groupFields(fields: DataField[]) {
    const map = new Map<string, DataField[]>([['', []]]);
    for (const field of fields) {
      const category = field.category?.trim() || '';
      if (!map.has(category)) map.set(category, []);
      map.get(category)!.push(field);
    }
    return Array.from(map.entries())
      .filter(([, items]) => items.length > 0)
      .map(([key, items]) => ({ key, category: key || $t('基本信息'), fields: items }));
  }

  const formGroups = $derived.by(() => groupFields(visibleFormFields));

  const detailDisplayFields = $derived(detailFields.length ? detailFields : listFields);
  const detailGroups = $derived.by(() => groupFields(detailDisplayFields));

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

  /** 字段在模型里的读写键：映射字段落到关联键，并兼容 camelCase/PascalCase；配置页读 configData */
  function formKeyOf(field: DataField): string {
    return resolveModelKey(field, configMode ? configData : formData);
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

  const deleteAllEnabled = $derived(Object.keys(currentQuery()).length > 0);

  function searchVisible(fields: DataField[]): DataField[] {
    return showAllSearch ? fields : fields.slice(0, 3);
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
        metaError = $t('页面元数据不可用，当前皮肤暂不支持该页面');
        return;
      }
      const isConfig = !Array.isArray(meta.list) && !!((meta.editForm?.length ?? 0) || (meta.addForm?.length ?? 0));
      if (isConfig) {
        configMode = true;
        configFields = meta.editForm?.length ? meta.editForm : meta.addForm ?? [];
        configTitle = meta.entity?.displayName || meta.entity?.name || $t('系统配置');
        setting = (meta.setting ?? {}) as PageSettingExt;
        applyAiContext({ page: 'form', mode: 'edit', id: 0 });
        await loadConfigData();
        return;
      }
      if (!Array.isArray(meta.list)) {
        metaError = $t('页面元数据不完整，当前皮肤暂不支持该页面');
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

      // 页面呈现配置：注册表优先，其次 /meta.ui.preset
      const preset = getPagePreset(typePath) ?? ((meta.ui as { preset?: PagePreset } | undefined)?.preset ?? null);
      if (preset) {
        if (preset.setting) setting = { ...setting, ...preset.setting };
        listFields = applyFieldPreset(listFields, preset.list);
        addFields = applyFieldPreset(addFields, preset.form);
        editFields = applyFieldPreset(editFields, preset.form);
        detailFields = applyFieldPreset(detailFields, preset.form);
        if (preset.search) searchFields = applyFieldPreset(searchFields, preset.search);
      }

      const presetTree = preset?.treeBy;
      const treeEnabled = metaSetting.tree || !!presetTree;
      columnPrefs = loadColumnPrefs(typePath);
      treeField = treeEnabled && presetTree !== false ? detectTreeField(listFields, pkField) : undefined;
      if (treeField) {
        expanded = new Set(collectExpandableKeys());
        pageSize = 1000;
      }
      resetAiPageContext();
      await Promise.all([loadData(), loadChartData()]);
    } catch (e) {
      metaError = $t('页面元数据加载失败：{0}', errorMessage(e));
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
      dataError = e?.response?.status === 403 ? $t('没有查看权限') : errorMessage(e, $t('数据加载失败'));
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
      configError = errorMessage(e, $t('配置加载失败'));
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
      toast.success($t('保存成功'));
      await loadConfigData();
    } catch (e) {
      configError = errorMessage(e, $t('保存失败'));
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
    takeFormSnapshot();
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
    takeFormSnapshot();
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
        takeFormSnapshot();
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

  const formDirty = $derived.by(() => {
    if (!showForm) return false;
    try {
      return JSON.stringify(formData) !== formSnapshot;
    } catch {
      return false;
    }
  });

  function takeFormSnapshot() {
    try {
      formSnapshot = JSON.stringify(formData);
    } catch {
      formSnapshot = '';
    }
  }

  function closeForm(force = false) {
    if (!force && formDirty) {
      showUnsavedConfirm = true;
      return;
    }
    showForm = false;
    showUnsavedConfirm = false;
    applyAiContext({ page: 'list', mode: 'add', id: 0 });
  }

  function confirmCloseForm() {
    showUnsavedConfirm = false;
    closeForm(true);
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
      toast.success(isEdit ? $t('编辑成功') : $t('新增成功'));
      showForm = false;
      applyAiContext({ page: 'list', mode: 'add', id: 0 });
      await loadData();
    } catch (e: any) {
      const fieldErrors = e?.fieldErrors as Array<{ field: string; message: string }> | undefined;
      if (fieldErrors?.length) {
        for (const item of fieldErrors) formErrors[item.field] = item.message;
      }
      formError = errorMessage(e, $t('操作失败'));
      toast.error(formError);
    } finally {
      submitting = false;
    }
  }

  // ── 删除 / 恢复 ──
  const softDeleteField = $derived(
    listFields.find((field) => ['deleted', 'isdeleted'].includes((field.name ?? '').toLowerCase()))?.name,
  );

  function confirmDelete(row: Record<string, unknown>) {
    deleteTargetId = rowKeyOf(row) ?? null;
    showDeleteConfirm = true;
  }

  async function handleDelete() {
    if (deleteTargetId == null) return;
    try {
      await getApi().page.remove(typePath, deleteTargetId);
      toast.success($t('删除成功'));
      showDeleteConfirm = false;
      deleteTargetId = null;
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('删除失败')));
    }
  }

  async function handleRestore(row: Record<string, unknown>) {
    const id = rowKeyOf(row);
    if (id == null) return;
    try {
      await getApi().page.restore(typePath, id);
      toast.success($t('恢复成功'));
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('恢复失败')));
    }
  }

  async function handleBatchDelete() {
    if (selectedIds.size === 0) return;
    try {
      await getApi().page.deleteSelect(typePath, [...selectedIds]);
      toast.success($t('批量删除成功'));
      selectedIds = new Set();
      showBatchConfirm = false;
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('批量删除失败')));
    }
  }

  /** 批量启用/停用：POST {type}/enableSelect|disableSelect，keys 逗号分隔 */
  async function setSelectedEnabled(enable: boolean) {
    if (selectedIds.size === 0) return;
    try {
      await getApi().client.post(`${typePath}/${enable ? 'enableSelect' : 'disableSelect'}`, {
        keys: [...selectedIds].join(','),
      });
      toast.success(enable ? $t('批量启用成功') : $t('批量停用成功'));
      selectedIds = new Set();
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('操作失败')));
    }
  }

  // ── 删除全部：按当前查询条件，无条件下禁用 ──
  function openDeleteAll() {
    deleteAllKeyword = '';
    showDeleteAll = true;
  }

  async function handleDeleteAll() {
    if (deletingAll) return;
    const params = currentQuery();
    if (Object.keys(params).length === 0) {
      toast.warning($t('请先设置查询条件，再删除全部'));
      return;
    }
    deletingAll = true;
    try {
      await getApi().page.deleteAll(typePath, params);
      toast.success($t('已按当前条件删除全部数据'));
      showDeleteAll = false;
      deleteAllKeyword = '';
      selectedIds = new Set();
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('删除全部失败')));
    } finally {
      deletingAll = false;
    }
  }

  // ── 导出 / 导入 / 开发 / 自定义工具栏 ──
  async function handleExport(format: string) {
    if (!format || exporting) return;
    exporting = true;
    try {
      // 共享包对带前导斜杠的实体路径会拼出 //Admin/User/export（协议相对地址），折叠成单斜杠
      const base = getApi().page.getExportUrl(typePath, format).replace(/^\/\//, '/');
      // 补充当前查询条件，导出结果与列表保持一致
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(currentQuery())) {
        if (value === null || value === undefined || value === '') continue;
        params.append(key, String(value));
      }
      const query = params.toString();
      const url = query ? `${base}${base.includes('?') ? '&' : '?'}${query}` : base;
      const name = await downloadExport(url, format, typePath);
      toast.success(`${$t('导出')}：${name}`);
    } catch (e) {
      toast.error(errorMessage(e, $t('导出失败')));
    } finally {
      exporting = false;
    }
  }

  async function handleImport(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const check = checkImport(file);
    if (!check.ok) {
      importResult = {
        show: true,
        name: file.name,
        format: check.format || fileExtension(file.name),
        ok: false,
        message: check.message,
        total: 0,
        success: 0,
        invalid: 0,
        failed: 0,
        errors: [],
      };
      toast.error(check.message);
      return;
    }
    try {
      const res = await getApi().page.importFile(typePath, file);
      const report = normalizeImportReport(res);
      const ok = !report.failedAll && !report.failed && !report.invalid;
      importResult = {
        show: true,
        name: file.name,
        format: check.format || '',
        ok,
        message: report.message || $t('导入成功'),
        total: report.total,
        success: report.success,
        invalid: report.invalid,
        failed: report.failed,
        errors: report.errors,
      };
      if (ok) toast.success(importResult.message);
      else toast.warning(`${$t('导入完成')}：${$t('成功')} ${report.success} · ${$t('无效')} ${report.invalid} · ${$t('失败')} ${report.failed}`);
      await loadData();
    } catch (e) {
      const response = (e as { response?: unknown })?.response;
      const report = normalizeImportReport(response ?? { code: 1, message: errorMessage(e, $t('导入失败')) });
      importResult = {
        show: true,
        name: file.name,
        format: check.format || '',
        ok: false,
        message: report.message,
        total: report.total,
        success: report.success,
        invalid: report.invalid,
        failed: report.failed,
        errors: report.errors,
      };
      if (report.success) await loadData();
      toast.error(importResult.message || $t('导入失败'));
    }
  }

  /** 下载失败行 CSV（行号,来源,原因；前端 Blob 生成） */
  function downloadImportErrors() {
    if (!importResult.errors.length) return;
    const csv = '\uFEFF' + toImportErrorCsv(importResult.errors);
    saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'import-errors.csv');
  }

  const developLabels: Record<string, string> = {
    Backup: $t('备份数据'),
    BackupAndExport: $t('备份并导出'),
    Restore: $t('还原备份'),
    Clear: $t('清空数据表'),
  };

  function askDevelop(action: string) {
    developAction = action;
    showDevelopConfirm = true;
  }

  async function runDevelop() {
    if (!developAction) return;
    try {
      const res = await getApi().client.get(`${typePath}/Develop`, { params: { act: developAction } });
      toast.success((res?.data as { message?: string } | undefined)?.message || $t('操作成功'));
      showDevelopConfirm = false;
      if (developAction !== 'Backup') await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('操作失败')));
    }
  }

  function toolbarKind(item: ToolbarItem): 'link' | 'upload' | 'action' | 'custom' {
    if (item.kind === 'link') return 'link';
    if (item.kind === 'upload') return 'upload';
    if (item.kind === 'custom') return 'custom';
    return 'action';
  }

  /** 皮肤内置渲染器；后端自定义按钮只声明名称 */
  const customRenderers: Record<string, (item: ToolbarItem) => void | Promise<void>> = {
    refresh: () => loadData(),
    clearSelection: () => {
      selectedIds = new Set();
    },
    export: () => handleExport('Excel'),
  };

  function runToolbarItem(item: ToolbarItem, rowKey?: string | number) {
    if (item.requiresSelection && selectedIds.size === 0 && rowKey === undefined) {
      toast.warning($t('请先选择数据'));
      return;
    }
    if (item.confirm) {
      pendingToolbar = item;
      showToolbarConfirm = true;
      pendingRowKey = rowKey ?? null;
      return;
    }
    void execToolbarItem(item, rowKey);
  }

  async function execToolbarItem(item: ToolbarItem, rowKey?: string | number) {
    const kind = toolbarKind(item);
    if (kind === 'link') {
      const url = item.url ?? '';
      const query = item.appendQuery ? new URLSearchParams(currentQuery() as never).toString() : '';
      const target = url + (query ? (url.includes('?') ? '&' : '?') + query : '');
      window.open(target, item.target || '_self');
      return;
    }
    if (kind === 'custom') {
      const renderer = (item.renderer ? customRenderers[item.renderer] : undefined) ?? (item.action ? customRenderers[item.action] : undefined);
      if (!renderer) {
        toast.warning($t('自定义按钮「{0}」未注册渲染器', item.displayName || item.name));
        return;
      }
      await renderer(item);
      return;
    }
    if (kind === 'upload') {
      pendingToolbar = item;
      if (item.accept) actionInput?.setAttribute('accept', item.accept);
      else actionInput?.removeAttribute('accept');
      actionInput?.click();
      return;
    }
    const params: Record<string, unknown> = {};
    for (const name of item.include ?? []) {
      if (name.toLowerCase() === 'keys') params.keys = rowKey !== undefined ? String(rowKey) : [...selectedIds].join(',');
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
      toast.success($t('操作成功'));
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('操作失败')));
    } finally {
      showToolbarConfirm = false;
      pendingToolbar = null;
      pendingRowKey = null;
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
      toast.success($t('上传成功'));
      await loadData();
    } catch (e) {
      toast.error(errorMessage(e, $t('上传失败')));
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
    const source = statData ?? clientStat;
    if (!source) return '';
    const value = rawFieldValue(source, field);
    if (value === null || value === undefined || value === '') return '';
    return formatFieldValue(field, value);
  }

  /** 后端未下发统计时，按当前页数值字段求和；首列标注“本页合计” */
  const clientStat = $derived(computeClientStat(listFields, data));

  const statSource = $derived(statData ?? clientStat);
  const isClientStat = $derived(!statData && !!clientStat);

  function isDeletedRow(row: Record<string, unknown>): boolean {
    if (!softDeleteField) return false;
    const value = getFieldValue(row, softDeleteField);
    return value === true || value === 1 || value === '1' || value === 'True' || value === 'true';
  }

  /** 行底色：服务端若下发 rowClass/_class/class 则采用；否则软删除行置灰 */
  function rowClass(row: Record<string, unknown>): string {
    const raw = String(getFieldValue(row, 'rowClass') ?? getFieldValue(row, '_class') ?? getFieldValue(row, 'class') ?? '');
    const tokens = raw.toLowerCase().match(/\b(success|warning|danger|error|muted|disabled)\b/g);
    if (tokens?.length) return `row-${tokens[0]}`;
    return isDeletedRow(row) ? 'row-muted' : '';
  }

  /** 单元格文字颜色：字段 class 中的语义 token */
  function cellClass(field: DataField): string {
    const raw = String(field.class ?? '').toLowerCase();
    const token = /\b(success|warning|danger|error|info|muted|strong)\b/.exec(raw)?.[1];
    return token ? `cell-${token}` : '';
  }

  /** 虚拟列渲染器名：优先字段 view，其次按 ItemType/控件推导（布尔勾叉、富文本等） */
  function renderKind(field: DataField): string {
    const view = String(field.view ?? '').trim().toLowerCase().replace(/view$/, '');
    if (view) return view;
    const itemType = (field.itemType ?? '').trim().toLowerCase();
    if (itemType === 'html' || itemType === 'richtext') return 'html';
    if (itemType === 'markdown') return 'markdown';
    if (itemType === 'switch' || itemType === 'boolean' || itemType === 'checkbox') return 'boolean';
    const widget = resolveWidget(field).widget;
    if (widget === 'switch') return 'boolean';
    if (widget === 'html') return 'html';
    if (widget === 'markdown') return 'markdown';
    return '';
  }

  function isVirtual(field: DataField): boolean {
    return !!String(field.view ?? '').trim();
  }

  /** 列宽：共享包按字段类型给出像素数，模板里补上单位 */
  function columnWidth(field: DataField): string {
    const width = resolveColumnWidth(field);
    if (typeof width === 'number') return `${width}px`;
    return width || 'auto';
  }

  function badgeColor(field: DataField, row: Record<string, unknown>): string {
    const token = String(field.class ?? '').toLowerCase();
    if (/\b(success)\b/.test(token)) return '#16a34a';
    if (/\b(warning)\b/.test(token)) return '#f59e0b';
    if (/\b(danger|error)\b/.test(token)) return '#ef4444';
    if (/\b(info)\b/.test(token)) return '#0ea5e9';
    if (/\b(muted)\b/.test(token)) return '#64748b';

    const text = cellText(row, field).toLowerCase();
    if (/^(true|1|yes|是|启用|启用中|active|enabled|成功|success|正常|通过)$/.test(text)) return '#16a34a';
    if (/^(false|0|no|否|停用|禁用|disabled|inactive|失败|fail|错误|error|异常)$/.test(text)) return '#ef4444';
    if (/待|pending|处理中|运行|warning|警告/.test(text)) return '#f59e0b';
    return '#6366f1';
  }

  function badgeStyle(field: DataField, row: Record<string, unknown>): string {
    const color = badgeColor(field, row);
    return `background:${color}1a;color:${color};border:1px solid ${color}33`;
  }

  function progressValue(row: Record<string, unknown>, field: DataField): number {
    const value = Number(rawFieldValue(row, field));
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(100, value));
  }

  function isRichField(field: DataField): boolean {
    const itemType = (field.itemType ?? '').toLowerCase();
    return itemType === 'html' || itemType === 'richtext' || itemType === 'markdown';
  }

  function richHtml(field: DataField, value: unknown): string {
    if (value === null || value === undefined || value === '') return '';
    const itemType = (field.itemType ?? '').toLowerCase();
    if (itemType === 'markdown') return renderAiMarkdown(String(value));
    return sanitizeHtml(value);
  }

  /** 当前行可用的自定义行操作（请求型按钮携带单行主键） */
  const rowActions = $derived(toolbarItems.filter((item) => item.kind === 'request' || item.kind === 'custom'));

  function leftOffset(index: number): number {
    let offset = canDelete && selectable ? 40 : 0;
    for (let i = 0; i < index; i++) {
      if (displayFields[i]?.fixed === 'left') offset += resolveColumnWidth(displayFields[i]) ?? 140;
    }
    return offset;
  }

  function rightOffset(index: number): number {
    let offset = 190;
    for (let i = displayFields.length - 1; i > index; i--) {
      if (displayFields[i]?.fixed === 'right') offset += resolveColumnWidth(displayFields[i]) ?? 140;
    }
    return offset;
  }

  function fixedStyle(field: DataField, index: number): string {
    if (field.fixed === 'left') return `left:${leftOffset(index)}px`;
    if (field.fixed === 'right') return `right:${rightOffset(index)}px`;
    return '';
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
    window.addEventListener('beforeunload', onBeforeUnload);
  });

  onDestroy(() => {
    unregisterAiFill?.();
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('beforeunload', onBeforeUnload);
    disposeCharts();
  });

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (!showForm || !formDirty) return;
    event.preventDefault();
    event.returnValue = '';
  }
</script>

<svelte:head>
  <title>{entityTitle || configTitle || $t('数据列表')} - {$siteTitle}</title>
</svelte:head>

{#if initializing}
  <PageSkeleton rows={9} />
{:else if metaError}
  <StatePage
    status="unsupported"
    message={metaError}
    actionText={$t('返回工作台')}
    onAction={() => (window.location.href = '/')}
  />
{:else if configMode}
  <!-- 配置页：ConfigController / ObjectController，无列表，仅字段表单 -->
  <div class="card">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-bold">{configTitle}</h2>
      <div class="flex gap-2">
        <button class="btn btn-outline btn-sm" disabled={configLoading} onclick={loadConfigData}>{$t('重置')}</button>
        {#if isSystemAdmin || Auth.EDIT.toString() in perms || Object.keys(perms).length === 0}
          <button class="btn btn-primary btn-sm" disabled={configSaving || configLoading} onclick={saveConfig} data-testid="config-save">{configSaving ? $t('保存中...') : $t('保存')}</button>
        {/if}
      </div>
    </div>
    {#if configError}
      <div role="alert" class="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{configError}</div>
    {/if}
    {#if configLoading}
      <PageSkeleton rows={6} />
    {:else}
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {#each configFields as field (field.name)}
          <div class={isWideField(field) ? 'sm:col-span-2' : ''}>
            <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)" for="config-{field.name}">
              {field.displayName || field.name}
              {#if isFieldRequired(field, configData)}<span class="text-red-500">*</span>{/if}
            </label>
            <FieldInput field={field} bind:value={configData[formKeyOf(field)]} uploadType={typePath} recordId={0} />
            {#if fieldHint(field)}
              <p class="mt-1 text-xs" style="color: var(--text-secondary)">{fieldHint(field)}</p>
            {/if}
          </div>
        {/each}
      </div>
      <p class="mt-4 text-xs" style="color: var(--text-secondary)">{$t('设置中心')} · ConfigController</p>
    {/if}
  </div>
{:else}
  <!-- 搜索区 -->
  {#if showSearch}
    <div class="card mb-3 p-3">
      <div class="flex flex-wrap items-end gap-3">
        {#each searchVisible(normalSearchFields) as field (field.name)}
          <SearchField {field} fields={searchFields} model={searchForm} onEnter={handleSearch} />
        {/each}
        <div class="flex flex-wrap items-end gap-2">
          {#each keywordSearchFields as field (field.name)}
            <SearchField {field} fields={searchFields} model={searchForm} onEnter={handleSearch} />
          {/each}
          <button class="btn btn-primary btn-sm" onclick={handleSearch} data-testid="search-submit">{$t('搜索')}</button>
          <button class="btn btn-outline btn-sm" onclick={resetSearch} data-testid="search-reset">{$t('重置')}</button>
          {#if normalSearchFields.length > 3}
            <button class="btn btn-outline btn-sm" onclick={() => (showAllSearch = !showAllSearch)} data-testid="search-advanced">
              {showAllSearch ? $t('收起') : $t('高级')}
            </button>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  {#if dataError}
    <div role="alert" class="mb-3 flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-700">
      <span class="flex-1">{dataError}</span>
      <button type="button" class="underline" onclick={() => loadData()}>{$t('重试')}</button>
    </div>
  {/if}

  <!-- 工具栏 -->
  <div class="mb-3 flex flex-wrap items-center gap-2">
    {#if canAdd}
      <button class="btn btn-primary btn-sm" onclick={openAdd} data-testid="add-button">{$t('新增')}</button>
    {/if}
    <button class="btn btn-outline btn-sm" onclick={() => loadData()} disabled={loading}>{$t('刷新')}</button>
    <button class="btn btn-outline btn-sm" onclick={toggleView} data-testid="view-toggle">{viewMode === 'table' ? $t('图表') : $t('表格')}</button>
    {#if listFields.length}
      <ColumnSetting fields={listFields} prefs={columnPrefs} onChange={(prefs) => { columnPrefs = prefs; saveColumnPrefs(typePath, prefs); }} />
    {/if}
    {#if canDevelop}
      <div class="relative">
        <button class="btn btn-outline btn-sm" style="border-color: var(--warning); color: var(--warning)" data-testid="develop-menu" onclick={() => (showDevelopMenu = !showDevelopMenu)}>
          {$t('高级')} ▾
        </button>
        {#if showDevelopMenu}
          <button type="button" class="fixed inset-0 z-30 cursor-default" aria-label={$t('关闭')} onclick={() => (showDevelopMenu = false)}></button>
          <div class="absolute left-0 top-full z-40 mt-1 w-40 rounded-md border p-1 shadow-lg" style="background: var(--bg); border-color: var(--border)">
            {#each Object.entries(developLabels) as [action, label] (action)}
              <button type="button" class="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-gray-100 dark:hover:bg-gray-800" onclick={() => { showDevelopMenu = false; askDevelop(action); }}>{label}</button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    <div class="flex-1"></div>

    {#each toolbarItems.filter((item) => !(item.requiresSelection && selectedIds.size === 0)) as item (item.name)}
      <button class="btn btn-outline btn-sm" onclick={() => runToolbarItem(item)}>{item.displayName || item.name}</button>
    {/each}
    {#if canExport}
      <select class="input w-32" disabled={exporting} onchange={(e) => { const select = e.currentTarget as HTMLSelectElement; handleExport(select.value); select.value = ''; }} data-testid="export-select">
        <option value="">{exporting ? $t('导出') + '...' : $t('导出') + '…'}</option>
        {#each EXPORT_FORMATS as format (format.key)}
          <option value={format.key}>{format.label}</option>
        {/each}
      </select>
    {/if}
    {#if canImport}
      <label class="btn btn-outline btn-sm cursor-pointer">
        {$t('导入')}
        <input type="file" accept=".csv,.xls,.xlsx,.json,.zip" class="hidden" onchange={handleImport} data-testid="import-input" />
      </label>
    {/if}
    {#if canDelete && !isReadOnly}
      <button
        type="button"
        class="btn btn-sm"
        style="border:1px solid var(--danger);color:var(--danger)"
        disabled={!deleteAllEnabled || deletingAll}
        title={deleteAllEnabled ? $t('删除全部') : $t('请先设置查询条件')}
        onclick={openDeleteAll}
        data-testid="delete-all"
      >{$t('删除全部')}</button>
    {/if}
    <input bind:this={actionInput} type="file" class="hidden" onchange={onActionFile} />
  </div>

  <!-- 批量操作条 -->
  {#if selectedIds.size > 0}
    <div class="batch-bar" data-testid="batch-bar">
      <span class="text-xs">{$t('已选择')} <b>{selectedIds.size}</b> {$t('项')}</span>
      <button type="button" class="text-xs underline" onclick={() => (selectedIds = new Set())}>{$t('清空选择')}</button>
      {#if canEdit && hasEnableField}
        <button type="button" class="btn btn-outline btn-sm" onclick={() => setSelectedEnabled(true)}>{$t('批量启用')}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick={() => setSelectedEnabled(false)}>{$t('批量停用')}</button>
      {/if}
      {#if canDelete}
        <button type="button" class="btn btn-danger btn-sm" onclick={() => (showBatchConfirm = true)}>{$t('批量删除')}</button>
      {/if}
      {#each toolbarItems.filter((item) => item.requiresSelection) as item (item.name)}
        <button type="button" class="btn btn-outline btn-sm" onclick={() => runToolbarItem(item)}>{item.displayName || item.name}</button>
      {/each}
    </div>
  {/if}

  <!-- 图表视图 -->
  {#if viewMode === 'chart'}
    <div class="card">
      {#if chartList.length}
        {#each chartList as _, idx (idx)}
          <div bind:this={chartEls[idx]} style="width: 100%; height: 380px;" data-testid="chart-item"></div>
        {/each}
      {:else}
        <p class="py-16 text-center text-sm" style="color: var(--text-secondary)">{$t('暂无数据')}</p>
      {/if}
    </div>
  {:else}
    <!-- 数据表格 -->
    <div class="card overflow-auto p-0">
      <table class="data-table" style="min-width: {tableMinWidth}px" data-testid="data-table">
        <thead>
          <tr>
            {#if canDelete && selectable}
              <th class="w-10 px-3 py-2.5"><input type="checkbox" checked={allSelected} onchange={toggleAll} aria-label={$t('全选')} /></th>
            {/if}
            {#each displayFields as field, columnIndex (field.name)}
              <th
                class={field.fixed ? 'col-fixed' : ''}
                style="width: {columnWidth(field)};text-align: {resolveColumnAlign(field)};{fixedStyle(field, columnIndex)}"
                aria-sort={sortField === field.name ? (sortDesc ? 'descending' : 'ascending') : 'none'}
              >
                <button type="button" class="inline-flex items-center gap-1" onclick={() => toggleSort(field)} title={field.headerTitle || ''}>
                  {field.header || field.displayName || field.name}
                  {#if sortField === field.name}<span class="text-[9px]" style="color: var(--primary)">{sortDesc ? '▼' : '▲'}</span>{/if}
                  {#if isVirtual(field)}<span class="virtual-mark" title={$t('虚拟列：{0}', field.view ?? '')}>ƒ</span>{/if}
                </button>
              </th>
            {/each}
            <th class="px-3 py-2.5 text-left" style="width: 190px">{$t('操作')}</th>
          </tr>
        </thead>
        <tbody>
          {#if loading && displayRows.length === 0}
            {#each Array(7) as _, index (index)}
              <tr>
                <td colspan={displayFields.length + (canDelete && selectable ? 2 : 1)} class="px-3 py-2" aria-hidden="true">
                  <div class="skeleton-line" style="width: {92 - (index % 3) * 7}%"></div>
                </td>
              </tr>
            {/each}
          {:else if dataError && displayRows.length === 0}
            <tr>
              <td colspan={displayFields.length + (canDelete && selectable ? 2 : 1)} class="px-3 py-12 text-center" style="color: var(--text-secondary)">
                <p class="text-sm">{$t('加载失败')}：{dataError}</p>
                <button type="button" class="btn btn-outline btn-sm mt-3" onclick={() => loadData()}>{$t('重试')}</button>
              </td>
            </tr>
          {:else if displayRows.length === 0}
            <tr>
              <td colspan={displayFields.length + (canDelete && selectable ? 2 : 1)} class="px-3 py-14 text-center">
                <p class="text-sm font-medium">{$t('还没有数据')}</p>
                <p class="mt-1 text-xs" style="color: var(--text-secondary)">{$t('试试调整查询条件，或新增第一条数据')}</p>
                <div class="mt-4 flex justify-center gap-2">
                  {#if canAdd}
                    <button type="button" class="btn btn-primary btn-sm" onclick={openAdd}>{$t('新增')}</button>
                  {/if}
                  {#if showSearch}
                    <button type="button" class="btn btn-outline btn-sm" onclick={resetSearch}>{$t('重置')}</button>
                  {/if}
                </div>
              </td>
            </tr>
          {:else}
            {#each displayRows as item (item.key)}
              <tr class={rowClass(item.row)} ondblclick={() => onRowDblclick(item.row)} data-row-key={item.key}>
                {#if canDelete && selectable}
                  <td class="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(rowKeyOf(item.row) as string | number)}
                      onchange={() => toggleOne(rowKeyOf(item.row) as string | number)}
                      aria-label={$t('选择行')}
                    />
                  </td>
                {/if}
                {#each displayFields as field, columnIndex (field.name)}
                  {@const kind = renderKind(field)}
                  {@const link = cellLink(item.row, field)}
                  {@const raw = rawFieldValue(item.row, field)}
                  <td
                    class="px-3 py-2 {cellClass(field)} {field.fixed ? 'col-fixed' : ''}"
                    style="text-align: {resolveColumnAlign(field)};{fixedStyle(field, columnIndex)}"
                    title={field.title ? String(field.title).replace(/\{(\w+)\}/g, (_, key: string) => String(getFieldValue(item.row, key) ?? '')) : undefined}
                  >
                    {#if treeField && columnIndex === 0}
                      <span class="inline-flex items-center gap-1 align-middle" style="padding-inline-start: {item.depth * 16}px">
                        {#if item.hasChildren}
                          <button type="button" class="w-4 text-xs" aria-label={$t('展开/折叠')} onclick={() => toggleExpand(item.key)}>{expanded.has(item.key) ? '▾' : '▸'}</button>
                        {:else}
                          <span class="w-4"></span>
                        {/if}
                      </span>
                    {/if}
                    {#if link}
                      <a href={link.href} target={link.target} rel="noopener noreferrer" class="underline" style="color: var(--primary)">{link.text || '-'}</a>
                    {:else if kind === 'badge' || kind === 'tag' || kind === 'status' || kind === 'pill'}
                      <span class="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium" style={badgeStyle(field, item.row)}>{cellText(item.row, field) || '-'}</span>
                    {:else if kind === 'progress'}
                      <span class="progress" title={String(progressValue(item.row, field)) + '%'}>
                        <span class="progress-bar" style="width: {progressValue(item.row, field)}%"></span>
                      </span>
                    {:else if kind === 'boolean' || kind === 'switch'}
                      {#if cellText(item.row, field) === $t('是')}
                        <span class="cell-success">✓</span>
                      {:else}
                        <span class="cell-muted">✗</span>
                      {/if}
                    {:else if kind === 'icon' && raw}
                      <Icon name={String(raw)} class="inline h-4 w-4" />
                    {:else if kind === 'html' || kind === 'richtext'}
                      <div class="rich-cell">{@html richHtml(field, raw)}</div>
                    {:else if kind === 'markdown'}
                      <div class="rich-cell">{@html renderAiMarkdown(String(raw ?? ''))}</div>
                    {:else if kind === 'image' || isImageField(field)}
                      {#if raw}
                        <img src={String(raw)} alt="" class="inline-block h-8 w-8 rounded object-cover" loading="lazy" />
                      {:else}-{/if}
                    {:else if kind === 'file' || isFileField(field)}
                      {#if raw}
                        <a class="underline" style="color: var(--primary)" href={String(raw)} target="_blank" rel="noopener noreferrer">{$t('下载')}</a>
                      {:else}-{/if}
                    {:else if kind === 'color' || isColorField(field)}
                      {#if raw}
                        <span class="inline-flex items-center gap-1">
                          <span class="inline-block h-3.5 w-3.5 rounded border" style="background: {String(raw)}; border-color: var(--border)"></span>
                          {cellText(item.row, field)}
                        </span>
                      {:else}-{/if}
                    {:else if kind === 'link'}
                      <span class="underline" style="color: var(--primary)">{cellText(item.row, field) || '-'}</span>
                    {:else}
                      <span class="inline-block max-w-[320px] truncate align-middle" title={cellText(item.row, field)}>{cellText(item.row, field) || '-'}</span>
                    {/if}
                  </td>
                {/each}
                <td class="px-3 py-2">
                  <div class="flex items-center gap-2 whitespace-nowrap">
                    <button type="button" class="text-xs" style="color: var(--primary)" onclick={() => openDetail(item.row)}>{$t('详情')}</button>
                    {#if canEdit}
                      <button type="button" class="text-xs" style="color: var(--primary)" onclick={() => openEdit(item.row)}>{$t('编辑')}</button>
                    {/if}
                    {#if canDelete && isDeletedRow(item.row)}
                      <button type="button" class="text-xs" style="color: var(--success)" onclick={() => handleRestore(item.row)}>{$t('恢复')}</button>
                    {:else if canDelete}
                      <button type="button" class="text-xs" style="color: var(--danger)" onclick={() => confirmDelete(item.row)}>{$t('删除')}</button>
                    {/if}
                    {#if rowActions.length}
                      <div class="relative">
                        <button type="button" class="text-xs" style="color: var(--text-secondary)" onclick={() => (rowMenuKey = rowMenuKey === item.key ? null : item.key)}>{$t('更多')} ▾</button>
                        {#if rowMenuKey === item.key}
                          <button type="button" class="fixed inset-0 z-30 cursor-default" aria-label={$t('关闭')} onclick={() => (rowMenuKey = null)}></button>
                          <div class="absolute right-0 top-full z-40 mt-1 w-32 rounded-md border p-1 shadow-lg" style="background: var(--bg); border-color: var(--border)">
                            {#each rowActions as action (action.name)}
                              <button type="button" class="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-gray-100 dark:hover:bg-gray-800" onclick={() => { rowMenuKey = null; runToolbarItem(action, rowKeyOf(item.row)); }}>{action.displayName || action.name}</button>
                            {/each}
                          </div>
                        {/if}
                      </div>
                    {/if}
                  </div>
                </td>
              </tr>
            {/each}
            {#if showFooter && statSource}
              <tr class="font-bold" style="background: var(--bg-secondary)">
                {#if canDelete && selectable}<td class="px-3 py-2"></td>{/if}
                {#each displayFields as field, index (field.name)}
                  <td class="px-3 py-2" style="text-align: {resolveColumnAlign(field)}">
                    {index === 0 ? (isClientStat ? $t('本页合计') : $t('合计')) : statValue(field)}
                  </td>
                {/each}
                <td class="px-3 py-2"></td>
              </tr>
            {/if}
          {/if}
        </tbody>
      </table>
    </div>

    <!-- 分页 -->
    {#if !treeField}
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2 text-xs" style="color: var(--text-secondary)">
          <span>{$t('合计')} {total} {$t('条')}</span>
          <select class="rounded border bg-transparent px-1 py-1 text-xs" style="border-color: var(--border)" value={pageSize} onchange={changePageSize}>
            {#each [10, 20, 50, 100] as size (size)}
              <option value={size}>{size} {$t('条/页')}</option>
            {/each}
          </select>
        </div>
        <div class="flex flex-wrap gap-1">
          <button class="btn btn-outline btn-sm" disabled={pageIndex <= 1} onclick={() => goPage(pageIndex - 1)}>{$t('上一页')}</button>
          {#each pageNumbers as p (p)}
            <button class="btn btn-sm" class:btn-primary={p === pageIndex} class:btn-outline={p !== pageIndex} onclick={() => goPage(p)}>{p}</button>
          {/each}
          <button class="btn btn-outline btn-sm" disabled={pageIndex >= totalPages} onclick={() => goPage(pageIndex + 1)}>{$t('下一页')}</button>
        </div>
      </div>
    {/if}
  {/if}
{/if}
<!-- 新增 / 编辑弹窗：宽屏三列栅格 + 底部固定操作栏（D-01） -->
{#if showForm}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onclick={(e) => { if (e.target === e.currentTarget) closeForm(); }}>
    <div class="card form-dialog w-full" data-testid="form-modal">
      <div class="form-dialog-header">
        <h3 class="text-lg font-bold">{isEdit ? $t('编辑') : $t('新增')} · {entityTitle || configTitle}</h3>
        <button type="button" class="text-lg opacity-60 hover:opacity-100" aria-label={$t('关闭')} onclick={() => closeForm()}>✕</button>
      </div>
      {#if formError}
        <div role="alert" class="mx-6 mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-600">{formError}</div>
      {/if}
      <div class="form-dialog-body">
        {#each formGroups as group (group.key)}
          <section class="form-section">
            {#if formGroups.length > 1}
              <h3 class="form-section-title">{group.category}</h3>
            {/if}
            <div class="form-grid">
              {#each group.fields as field (field.name)}
                <div class="form-field {isWideField(field) ? 'form-field--wide' : ''}">
                  <label class="mb-1 block text-sm font-medium" style="color: var(--text-secondary)">
                    {field.displayName || field.name}
                    {#if isFieldRequired(field, formData)}<span class="text-red-500">*</span>{/if}
                    {#if field.readOnly || field.primaryKey}
                      <span class="ml-1 rounded px-1 text-[10px]" style="background: var(--bg-secondary)">{$t('只读')}</span>
                    {/if}
                  </label>
                  <FieldInput
                    field={field}
                    bind:value={formData[formKeyOf(field)]}
                    uploadType={typePath}
                    recordId={Number(formRecordId) || 0}
                  />
                  {#if formErrors[field.name]}
                    <p class="mt-1 text-xs text-red-600" role="alert">{formErrors[field.name]}</p>
                  {:else if fieldHint(field)}
                    <p class="mt-1 text-xs" style="color: var(--text-secondary)">{fieldHint(field)}</p>
                  {/if}
                </div>
              {/each}
            </div>
          </section>
        {/each}
      </div>
      <div class="form-actions">
        <div class="form-actions-hint">
          <span class="text-[11px]" style="color: var(--text-secondary)">* {$t('必填')}</span>
          {#if formDirty}
            <span class="text-[11px]" style="color: var(--text-secondary)">{$t('未保存的内容将丢失，确定离开吗？')}</span>
          {/if}
        </div>
        <div class="flex gap-3">
          <button type="button" class="btn btn-outline" onclick={() => closeForm()}>{$t('取消')}</button>
          <button type="button" class="btn btn-primary" disabled={submitting} onclick={handleSave} data-testid="form-save">{submitting ? $t('保存中...') : $t('保存')}</button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- 未保存确认 -->
{#if showUnsavedConfirm}
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50" role="dialog" aria-modal="true">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{$t('未保存的内容将丢失，确定离开吗？')}</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">{$t('未保存的内容将丢失，确定离开吗？')}</p>
      <div class="flex justify-end gap-3">
        <button type="button" class="btn btn-outline" onclick={() => (showUnsavedConfirm = false)}>{$t('取消')}</button>
        <button type="button" class="btn btn-danger" onclick={confirmCloseForm}>{$t('确认')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 详情弹窗 -->
{#if showDetail}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onclick={(e) => { if (e.target === e.currentTarget) closeDetail(); }}>
    <div class="card m-4 max-h-[88vh] w-full max-w-2xl overflow-auto" data-testid="detail-modal">
      <div class="mb-4 flex items-center justify-between gap-2">
        <h3 class="text-lg font-bold">{$t('详情')} · {entityTitle || configTitle}</h3>
        <button type="button" class="text-lg opacity-60 hover:opacity-100" aria-label={$t('关闭')} onclick={closeDetail}>✕</button>
      </div>
      {#each detailGroups as group (group.key)}
        <section class="form-section">
          {#if detailGroups.length > 1}
            <h3 class="form-section-title">{group.category}</h3>
          {/if}
          <dl class="space-y-2">
            {#each group.fields as field (field.name)}
              {@const link = cellLink(detailData, field)}
              {@const raw = rawFieldValue(detailData, field)}
              <div class="flex gap-3 border-b py-1.5 text-sm" style="border-color: var(--border)">
                <dt class="w-32 flex-shrink-0" style="color: var(--text-secondary)">{field.displayName || field.name}</dt>
                <dd class="flex-1 break-all">
                  {#if link}
                    <a class="underline" style="color: var(--primary)" href={link.href} target={link.target} rel="noopener noreferrer">{link.text || '-'}</a>
                  {:else if isRichField(field)}
                    <div class="rich-detail">{@html richHtml(field, raw)}</div>
                  {:else if isImageField(field) && raw}
                    <img src={String(raw)} alt="" class="max-h-48 rounded border object-contain" style="border-color: var(--border)" />
                  {:else if isFileField(field) && raw}
                    <a class="underline" style="color: var(--primary)" href={String(raw)} target="_blank" rel="noopener noreferrer">{$t('下载')}</a>
                  {:else if isColorField(field) && raw}
                    <span class="inline-flex items-center gap-1">
                      <span class="inline-block h-3.5 w-3.5 rounded border" style="background: {String(raw)}; border-color: var(--border)"></span>
                      {cellText(detailData, field)}
                    </span>
                  {:else if isJsonField(field) && raw}
                    <pre class="max-h-80 overflow-auto rounded border p-2 text-xs whitespace-pre-wrap break-all" style="border-color: var(--border); background: var(--panel, #f5f5f5); font-family: ui-monospace, SFMono-Regular, Menlo, monospace">{formatJsonText(raw)}</pre>
                  {:else}
                    {cellText(detailData, field) || '-'}
                  {/if}
                </dd>
              </div>
            {/each}
          </dl>
        </section>
      {/each}
      <div class="mt-6 flex justify-end gap-2">
        {#if canEdit}
          <button type="button" class="btn btn-primary" onclick={() => { closeDetail(); const row = displayRows.find((item) => String(readRowId(item.row)) === String(rowKeyOf(detailData))); if (row) void openEdit(row.row); }}>{$t('编辑')}</button>
        {/if}
        <button type="button" class="btn btn-outline" onclick={closeDetail}>{$t('关闭')}</button>
      </div>
    </div>
  </div>
{/if}
<!-- 删除确认 -->
{#if showDeleteConfirm}
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{$t('确认删除')}</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">{$t('此操作不可撤销，确定要删除吗？')}</p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => { showDeleteConfirm = false; deleteTargetId = null; }}>{$t('取消')}</button>
        <button class="btn btn-danger" onclick={handleDelete}>{$t('删除')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 批量删除确认 -->
{#if showBatchConfirm}
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{$t('批量删除')}</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">{$t('确认删除选中的')} {selectedIds.size} {$t('条记录')}</p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => (showBatchConfirm = false)}>{$t('取消')}</button>
        <button class="btn btn-danger" onclick={handleBatchDelete}>{$t('删除')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 删除全部确认：必须输入“删除” -->
{#if showDeleteAll}
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{$t('删除全部')}</h3>
      <p class="mb-3 text-sm" style="color: var(--text-secondary)">
        {$t('删除后不可恢复')}。{$t('已选择')}：{Object.keys(currentQuery()).length} {$t('项')}
      </p>
      {#if Object.keys(currentQuery()).length === 0}
        <p class="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-700">{$t('请先设置查询条件，再删除全部')}</p>
      {:else}
        <p class="mb-2 text-xs" style="color: var(--text-secondary)">{$t('请输入「删除」确认')}：<b>{deleteAllConfirmWord}</b></p>
        <input class="input" bind:value={deleteAllKeyword} placeholder={deleteAllConfirmWord} data-testid="delete-all-confirm" />
      {/if}
      <div class="mt-4 flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => (showDeleteAll = false)}>{$t('取消')}</button>
        <button
          class="btn btn-danger"
          disabled={deletingAll || deleteAllKeyword.trim() !== deleteAllConfirmWord || Object.keys(currentQuery()).length === 0}
          onclick={handleDeleteAll}
        >{$t('确认')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 导入结果：汇总 + 可滚动明细 + 失败行 CSV（C-07） -->
{#if importResult.show}
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-2xl">
      <h3 class="mb-2 text-lg font-bold">{$t('导入结果')}</h3>
      <dl class="space-y-1.5 text-sm">
        <div class="flex justify-between gap-3"><dt style="color: var(--text-secondary)">{$t('名称')}</dt><dd class="truncate">{importResult.name}</dd></div>
        <div class="flex justify-between gap-3"><dt style="color: var(--text-secondary)">{$t('自动识别')}</dt><dd>{importResult.format || '-'}</dd></div>
      </dl>
      <div class="import-summary">
        <span>{$t('总计')} <b>{importResult.total}</b></span>
        <span style="color: var(--success)">{$t('成功')} <b>{importResult.success}</b></span>
        <span>{$t('无效')} <b>{importResult.invalid}</b></span>
        <span style="color: {importResult.failed ? 'var(--danger)' : 'inherit'}">{$t('失败')} <b>{importResult.failed}</b></span>
      </div>
      {#if importResult.errors.length}
        <div class="import-errors-head">
          <span>{$t('失败行会被跳过，详情见下表')}</span>
          <button type="button" class="btn btn-outline btn-xs" onclick={downloadImportErrors}>{$t('下载失败行 CSV')}</button>
        </div>
        <div class="import-table-wrap">
          <table class="data-table import-table">
            <thead>
              <tr>
                <th style="width: 72px">{$t('行号')}</th>
                <th style="width: 140px">{$t('来源')}</th>
                <th>{$t('原因')}</th>
              </tr>
            </thead>
            <tbody>
              {#each importResult.errors as row, index (index)}
                <tr>
                  <td style="color: var(--danger); white-space: nowrap">{row.line > 0 ? row.line : '—'}</td>
                  <td class="truncate">{row.sheet || '—'}</td>
                  <td style="word-break: break-word">{row.message}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      <p class="mt-3 rounded px-3 py-2 text-xs" style="background: var(--bg-secondary); color: {importResult.ok ? 'var(--success)' : 'var(--danger)'}">{importResult.message}</p>
      <div class="mt-4 flex justify-end">
        <button class="btn btn-outline" onclick={() => (importResult.show = false)}>{$t('关闭')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 开发操作确认 -->
{#if showDevelopConfirm}
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{developLabels[developAction] || developAction}</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">
        {developAction === 'Clear' ? $t('将清空当前实体全部数据，且不可恢复，确认继续？') : `确认执行「${developLabels[developAction] || developAction}」？`}
      </p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => (showDevelopConfirm = false)}>{$t('取消')}</button>
        <button class="btn btn-danger" onclick={runDevelop}>{$t('确认')}</button>
      </div>
    </div>
  </div>
{/if}

<!-- 自定义工具栏确认 -->
{#if showToolbarConfirm && pendingToolbar}
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
    <div class="card m-4 w-full max-w-sm">
      <h3 class="mb-2 text-lg font-bold">{pendingToolbar.displayName || pendingToolbar.name}</h3>
      <p class="mb-6 text-sm" style="color: var(--text-secondary)">{pendingToolbar.confirm}</p>
      <div class="flex justify-end gap-3">
        <button class="btn btn-outline" onclick={() => { showToolbarConfirm = false; pendingToolbar = null; pendingRowKey = null; }}>{$t('取消')}</button>
        <button class="btn btn-primary" onclick={() => pendingToolbar && execToolbarItem(pendingToolbar, pendingRowKey ?? undefined)}>{$t('确认')}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  /* 新增 / 编辑弹窗：宽屏三列 / 中屏两列 / 窄屏单列（D-01），底部操作栏固定 */
  .form-dialog {
    display: flex;
    flex-direction: column;
    width: min(1040px, 92vw);
    max-height: calc(100dvh - 32px);
    margin: 16px;
    padding: 0;
    overflow: hidden;
  }
  .form-dialog-header {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 20px 24px 12px;
  }
  .form-dialog-body {
    flex: 1 1 auto;
    min-height: 0;
    padding: 0 24px;
    overflow-y: auto;
  }
  .form-section + .form-section {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
  }
  .form-section-title {
    margin: 0 0 12px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
  }
  .form-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px 20px;
    align-items: start;
  }
  .form-field {
    min-width: 0;
  }
  .form-field--wide {
    grid-column: 1 / -1;
  }
  .form-actions {
    position: sticky;
    bottom: 0;
    z-index: 2;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 24px;
    border-top: 1px solid var(--border);
    background: var(--bg);
  }
  .form-actions-hint {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  @media (max-width: 1199.98px) {
    .form-dialog {
      width: min(880px, 94vw);
    }
    .form-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 959.98px) {
    .form-dialog {
      width: 100vw;
      max-width: 100vw;
      height: 100dvh;
      max-height: 100dvh;
      margin: 0;
      border-radius: 0;
    }
    .form-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .batch-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
    border: 1px solid var(--primary);
    border-radius: 8px;
    background: var(--primary-weak);
    padding: 8px 12px;
  }
  .skeleton-line {
    height: 18px;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--bg-secondary) 25%, rgba(148, 163, 184, 0.18) 37%, var(--bg-secondary) 63%);
    background-size: 400% 100%;
    animation: shimmer 1.4s ease infinite;
  }
  @keyframes shimmer {
    0% { background-position: 100% 50%; }
    100% { background-position: 0 50%; }
  }
  .progress {
    display: inline-block;
    width: 90px;
    height: 6px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--bg-secondary);
  }
  .progress-bar {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--primary);
  }
  .rich-cell {
    max-height: 64px;
    max-width: 320px;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.5;
  }
  .rich-cell :global(img) { max-height: 56px; }
  .rich-cell :global(p) { margin: 0; }
  .rich-detail {
    max-height: 420px;
    overflow: auto;
    font-size: 13px;
    line-height: 1.7;
  }
  .rich-detail :global(img) { max-width: 100%; }
  .rich-detail :global(pre) { overflow-x: auto; background: var(--bg-secondary); padding: 8px; border-radius: 6px; }
  .import-summary {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    margin: 8px 0;
    padding: 8px 12px;
    border-radius: var(--radius);
    background: var(--bg-secondary);
  }
  .import-errors-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--text-secondary);
  }
  .import-table-wrap {
    max-height: 260px;
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .import-table {
    width: 100%;
    font-size: 12px;
  }
  .import-table th {
    position: sticky;
    top: 0;
    z-index: 1;
  }
</style>