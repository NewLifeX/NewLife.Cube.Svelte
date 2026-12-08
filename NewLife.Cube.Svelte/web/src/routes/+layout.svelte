<script lang="ts">
  import { onMount, onDestroy, type Snippet } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import {
    closeAllTabs,
    closeOtherTabs,
    closeTab,
    createTab,
    extractTokenFromHash,
    openTab,
    shouldAutoCollapseSidebar,
    type MenuItem,
    type TabItem,
  } from '@newlifex/cube';
  import { collapsed, darkMode, layoutMode, setLayout, setTheme, siteConfig, siteTitle, themeMode } from '#lib/stores/app.ts';
  import { user, menus, fetchUserInfo, fetchMenus, logout } from '#lib/stores/user.ts';
  import { startNotifyStream, stopNotifyStream, resetNotify } from '#lib/stores/notify.ts';
  import { getApi } from '#lib/api.ts';
  import { isAuthPath, buildLoginLocation } from '#lib/utils/redirect.ts';
  import { filterMenus, findMenuChain, menuHref, visibleMenus } from '#lib/utils/menu.ts';
  import { applyLanguage, loadLanguage, t } from '#lib/utils/i18n.ts';
  import MenuSearch from '#lib/components/MenuSearch.svelte';
  import LanguageSwitch from '#lib/components/LanguageSwitch.svelte';
  import AiAssistant from '#lib/components/AiAssistant.svelte';
  import ToastHost from '#lib/components/ToastHost.svelte';
  import SideMenu from '#lib/components/SideMenu.svelte';
  import TopMenu from '#lib/components/TopMenu.svelte';
  import Breadcrumb from '#lib/components/Breadcrumb.svelte';
  import UserMenu from '#lib/components/UserMenu.svelte';
  import NotifyBell from '#lib/components/NotifyBell.svelte';
  import PageSkeleton from '#lib/components/PageSkeleton.svelte';
  import '../app.css';

  interface Props {
    children?: Snippet;
  }

  let { children }: Props = $props();

  const TABS_KEY = 'cube-svelte.tabs';
  const authPage = $derived(isAuthPath(page.url.pathname));
  const isTop = $derived($layoutMode === 'top');
  const isMix = $derived($layoutMode === 'mix');

  let showUser = $state(false);
  let isNarrow = $state(false);
  let mobileOpen = $state(false);
  let menuSearchOpen = $state(false);
  let menuKeyword = $state('');
  let ready = $state(false);

  // --- 多标签页 ---
  let tabs: TabItem[] = $state([]);
  let activeTabId = $state('');

  // 值为词表键，渲染时用 $t 翻译
  const PAGE_TITLE_KEYS: Record<string, string> = {
    '/': '工作台',
    '/account/profile': '个人资料',
    '/account/security': '安全设置',
    '/account/tenants': '我的租户',
    '/notify': '消息中心',
    '/admin/role': '角色权限',
    '/admin/settings': '设置中心',
    '/admin/files': '文件管理',
    '/admin/tools': '系统工具',
    '/admin/tenantuser/manage': '成员管理',
  };

  function tabStorage(): Storage | null {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage : null;
    } catch {
      return null;
    }
  }

  function loadTabs() {
    try {
      const raw = tabStorage()?.getItem(TABS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as TabItem[];
      if (Array.isArray(parsed)) tabs = parsed.filter((item) => item?.id && item?.fullPath);
    } catch {
      /* ignore */
    }
  }

  function saveTabs() {
    try {
      tabStorage()?.setItem(TABS_KEY, JSON.stringify(tabs));
    } catch {
      /* ignore */
    }
  }

  // 必须在首个同步 effect 覆盖 localStorage 之前读取已持久化标签页
  if (typeof window !== 'undefined') loadTabs();

  $effect(() => {
    page.url.pathname;
    mobileOpen = false;
    showUser = false;
    menuKeyword = '';
  });

  const currentChain = $derived(findMenuChain($menus, page.url.pathname));
  const currentTitle = $derived.by(() => {
    const chain = currentChain;
    if (chain.length) return chain[chain.length - 1].displayName || chain[chain.length - 1].name;
    const key = PAGE_TITLE_KEYS[page.url.pathname];
    return (key && $t(key)) || page.url.pathname;
  });

  $effect(() => {
    if (authPage) return;
    const path = page.url.pathname;
    const fullPath = path + page.url.search;
    const tab = createTab(path, fullPath, currentTitle);
    const existing = tabs.find((item) => item.id === tab.id);
    if (existing && existing.title === tab.title) {
      activeTabId = tab.id;
      return;
    }
    tabs = openTab(tabs, tab);
    activeTabId = tab.id;
    saveTabs();
  });

  function activateTab(tab: TabItem) {
    if (tab.id === activeTabId) return;
    void goto(tab.fullPath);
  }

  function closeTabAndNavigate(id: string) {
    const result = closeTab(tabs, id, activeTabId);
    tabs = result.tabs;
    saveTabs();
    if (result.nextActiveId) {
      activeTabId = result.nextActiveId;
      const next = result.tabs.find((item) => item.id === result.nextActiveId);
      if (next) void goto(next.fullPath);
    }
  }

  function closeOthers() {
    tabs = closeOtherTabs(tabs, activeTabId);
    saveTabs();
  }

  function closeAll() {
    tabs = closeAllTabs(tabs);
    saveTabs();
    const home = tabs[0];
    if (home) {
      activeTabId = home.id;
      void goto(home.fullPath);
    }
  }

  async function handleLogout() {
    resetNotify();
    await logout();
    await goto('/login');
  }

  const filteredMenus = $derived(filterMenus(visibleMenus($menus), menuKeyword));

  /** 混合布局侧栏：仅显示当前一级菜单的子级 */
  const activeRoot = $derived(currentChain[0] ?? null);
  const mixMenus = $derived((activeRoot?.children ?? []) as MenuItem[]);
  const showSidebar = $derived(!isTop && !isNarrow && (!isMix || mixMenus.length > 0));

  function onMenuSearchSelect(item: MenuItem) {
    const href = menuHref(item.url);
    if (!href) return;
    if (item.newWindow || /^https?:/i.test(href)) window.open(href, '_blank', 'noopener');
    else void goto(href);
  }

  function onGlobalKeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      if (authPage) return;
      event.preventDefault();
      menuSearchOpen = true;
    }
  }

  onMount(() => {
    window.addEventListener('keydown', onGlobalKeydown);
    return () => window.removeEventListener('keydown', onGlobalKeydown);
  });

  onMount(async () => {
    applyLanguage(loadLanguage() || 'zh-CN');

    // SSO 回跳：先从 #token= 写入令牌再判断登录态，否则会被守卫重定向到登录页
    const hashToken = extractTokenFromHash();
    if (hashToken) {
      getApi().tokenManager.setToken(hashToken);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    try {
      const siteRes = await getApi().site.getSite();
      if (siteRes?.data) {
        siteConfig.set(siteRes.data);
        applyLanguage(loadLanguage() || siteRes.data.language?.current || siteRes.data.language?.default || 'zh-CN');
      }
    } catch {
      /* ignore */
    }

    if (!authPage) {
      await fetchUserInfo();
      if (!getApi().tokenManager.getToken()) {
        const target = page.url.pathname + page.url.search;
        const login = buildLoginLocation(target);
        await goto(login.redirect ? `${login.path}?redirect=${encodeURIComponent(login.redirect)}` : login.path, { replace: true });
        return;
      }
      await fetchMenus();
      startNotifyStream();
    }
    ready = true;
  });

  onDestroy(() => {
    window.removeEventListener('resize', syncResponsive);
    stopNotifyStream();
  });

  // 窄屏使用抽屉菜单；宽屏恢复用户手动展开
  let autoCollapsed = false;
  function syncResponsive() {
    const narrow = shouldAutoCollapseSidebar(window.innerWidth);
    isNarrow = narrow;
    if (narrow) {
      if (!$collapsed) {
        collapsed.update((value) => !value);
        autoCollapsed = true;
      }
    } else {
      mobileOpen = false;
      if (autoCollapsed) {
        if ($collapsed) collapsed.update((value) => !value);
        autoCollapsed = false;
      }
    }
  }

  onMount(() => {
    syncResponsive();
    window.addEventListener('resize', syncResponsive);
    return () => window.removeEventListener('resize', syncResponsive);
  });

  const layoutOptions = [
    { key: 'side', label: $t('左右布局') },
    { key: 'top', label: $t('上下布局') },
    { key: 'mix', label: $t('混合布局') },
  ] as const;
</script>

{#if authPage}
  {@render children?.()}
{:else}
  <div class="app-shell" data-layout={$layoutMode}>
    <!-- 侧栏（左右 / 混合） -->
    {#if showSidebar}
      <aside class="app-sidebar" style="width: {$collapsed ? '64px' : '248px'}">
        {#if !$collapsed}
          <div class="sidebar-brand">
            {#if $siteConfig?.logo}
              <img src={$siteConfig.logo} alt="" class="h-7 w-7 rounded object-contain" />
            {/if}
            <span class="truncate" title={$siteTitle}>{$siteTitle}</span>
          </div>
          <div class="sidebar-search">
            <input class="sidebar-input" placeholder={$t('搜索菜单')} bind:value={menuKeyword} data-testid="sidebar-menu-search" />
          </div>
        {:else}
          <div class="sidebar-brand sidebar-brand-collapsed" title={$siteTitle}>
            {#if $siteConfig?.logo}
              <img src={$siteConfig.logo} alt="" class="h-7 w-7 rounded object-contain" />
            {:else}
              <span class="text-sm font-bold text-white">{($siteTitle || $t('魔')).charAt(0)}</span>
            {/if}
          </div>
        {/if}

        {#if isMix && !$collapsed && activeRoot}
          <div class="sidebar-section-title">{activeRoot.displayName || activeRoot.name}</div>
        {/if}

        <div class="sidebar-scroll">
          {#if isMix}
            <SideMenu menus={mixMenus} collapsed={$collapsed} />
          {:else}
            <SideMenu menus={filteredMenus} collapsed={$collapsed} />
          {/if}
        </div>

        {#if !$collapsed}
          <div class="sidebar-foot">
            <span class="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
            <span class="truncate">{$t('已连接')}</span>
          </div>
        {/if}
      </aside>
    {/if}

    <!-- 手机抽屉 -->
    {#if isNarrow && mobileOpen}
      <div class="fixed inset-0 z-[60] flex">
        <button type="button" aria-label={$t('关闭菜单')} class="absolute inset-0 bg-black/45" onclick={() => (mobileOpen = false)}></button>
        <aside class="drawer">
          <div class="drawer-head">
            <span class="truncate font-semibold text-white">{$siteTitle}</span>
            <button type="button" class="text-white/80 hover:text-white" aria-label={$t('关闭菜单')} onclick={() => (mobileOpen = false)}>✕</button>
          </div>
          <div class="sidebar-search">
            <input class="sidebar-input" placeholder={$t('搜索菜单')} bind:value={menuKeyword} />
          </div>
          <div class="sidebar-scroll">
            <SideMenu menus={filteredMenus} collapsed={false} />
          </div>
        </aside>
      </div>
    {/if}

    <div class="app-body">
      <header class="app-header">
        {#if isNarrow || !isTop}
          <button
            type="button"
            class="icon-btn"
            aria-label={isNarrow ? $t('关闭菜单') : $t('折叠侧栏')}
            onclick={() => (isNarrow ? (mobileOpen = true) : collapsed.update((v) => !v))}
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        {/if}

        {#if isTop || isMix}
          <a class="header-brand" href="/" title={$siteTitle}>
            {#if $siteConfig?.logo}
              <img src={$siteConfig.logo} alt="" class="h-7 w-7 rounded object-contain" />
            {/if}
            <span class="hidden truncate sm:inline">{$siteTitle}</span>
          </a>
        {/if}

        {#if !isNarrow}
          <Breadcrumb items={currentChain.length ? currentChain : []} />
        {/if}

        {#if !isNarrow && (isTop || isMix)}
          <div class="header-nav">
            <TopMenu menus={visibleMenus($menus)} />
          </div>
        {/if}

        <div class="flex-1"></div>

        <button
          type="button"
          class="icon-btn hidden sm:flex"
          title={$t('搜索菜单 (Ctrl+K)')}
          aria-label={$t('搜索菜单')}
          onclick={() => (menuSearchOpen = true)}
          data-testid="menu-search-trigger"
        >
          <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" /></svg>
        </button>

        <button type="button" class="icon-btn" title={$t('刷新当前页')} aria-label={$t('刷新')} onclick={() => window.location.reload()}>
          <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
        </button>

        <NotifyBell />

        <label class="layout-select hidden md:inline-flex" title={$t('布局')}>
          <span class="sr-only">{$t('布局')}</span>
          <select
            value={$layoutMode}
            aria-label={$t('布局')}
            onchange={(event) => setLayout((event.currentTarget as HTMLSelectElement).value as 'side' | 'top' | 'mix')}
          >
            {#each layoutOptions as item (item.key)}
              <option value={item.key}>{$t(item.label)}</option>
            {/each}
          </select>
        </label>

        <LanguageSwitch options={$siteConfig?.language?.options} current={$siteConfig?.language?.current} locked={$siteConfig?.language?.locked} />

        <button
          type="button"
          class="icon-btn"
          aria-label={$t('切换深浅主题')}
          title={$t('切换深浅主题')}
          onclick={() => setTheme($themeMode === 'dark' ? 'light' : 'dark')}
          data-testid="theme-toggle"
        >
          {#if $darkMode}
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
          {:else}
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
          {/if}
        </button>

        <UserMenu />
      </header>

      <main class="app-main">
        {#if tabs.length > 1}
          <div class="tab-strip" data-testid="tab-strip">
            {#each tabs as tab (tab.id)}
              <span class="tab-pill" class:tab-pill-active={tab.id === activeTabId}>
                <button type="button" class="max-w-40 truncate" onclick={() => activateTab(tab)}>{tab.title}</button>
                {#if tab.closable}
                  <button type="button" class="tab-close" aria-label={$t('关闭标签')} onclick={() => closeTabAndNavigate(tab.id)}>×</button>
                {/if}
              </span>
            {/each}
            <button type="button" class="tab-action" onclick={closeOthers}>{$t('关闭其它')}</button>
            <button type="button" class="tab-action" onclick={closeAll}>{$t('关闭全部')}</button>
          </div>
        {/if}

        {#if !ready}
          <PageSkeleton rows={8} />
        {:else}
          {@render children?.()}
        {/if}
      </main>
    </div>
  </div>

  <MenuSearch bind:open={menuSearchOpen} menus={$menus} onSelect={onMenuSearchSelect} onClose={() => (menuSearchOpen = false)} />
  {#if $siteConfig?.features?.ai?.enabled === true}
    <AiAssistant />
  {/if}
{/if}

<ToastHost />

<style>
  .app-shell {
    display: flex;
    height: 100vh;
    overflow: hidden;
    background: var(--bg-secondary);
  }
  .app-sidebar {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--bg-sidebar);
    transition: width 0.2s ease;
    flex: none;
  }
  .sidebar-brand {
    display: flex;
    min-height: 56px;
    align-items: center;
    gap: 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    padding: 8px 14px;
    color: #fff;
    font-size: 13px;
    font-weight: 700;
  }
  .sidebar-brand-collapsed {
    justify-content: center;
    padding: 8px 0;
  }
  .sidebar-search {
    padding: 8px 10px;
  }
  .sidebar-input {
    width: 100%;
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.08);
    padding: 5px 8px;
    color: #fff;
    font-size: 12px;
    outline: none;
  }
  .sidebar-input::placeholder {
    color: rgba(255, 255, 255, 0.45);
  }
  .sidebar-section-title {
    padding: 6px 14px;
    color: rgba(255, 255, 255, 0.5);
    font-size: 11px;
    letter-spacing: 0.02em;
  }
  .sidebar-scroll {
    flex: 1;
    overflow-y: auto;
    padding: 0 6px;
  }
  .sidebar-foot {
    display: flex;
    align-items: center;
    gap: 6px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding: 8px 14px;
    color: rgba(255, 255, 255, 0.6);
    font-size: 11px;
  }
  .drawer {
    position: relative;
    z-index: 70;
    display: flex;
    width: 264px;
    flex-direction: column;
    overflow: hidden;
    background: var(--bg-sidebar);
    box-shadow: 0 0 40px rgba(0, 0, 0, 0.4);
  }
  .drawer-head {
    display: flex;
    min-height: 56px;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    padding: 8px 14px;
    font-size: 13px;
  }
  .app-body {
    display: flex;
    min-width: 0;
    flex: 1;
    flex-direction: column;
    overflow: hidden;
  }
  .app-header {
    display: flex;
    height: 56px;
    flex: none;
    align-items: center;
    gap: 6px;
    border-bottom: 1px solid var(--border);
    background: var(--bg);
    padding: 0 12px;
  }
  .header-brand {
    display: inline-flex;
    max-width: 190px;
    align-items: center;
    gap: 7px;
    color: var(--text);
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
  }
  .header-nav {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    padding-left: 8px;
  }
  .icon-btn {
    display: inline-flex;
    height: 34px;
    width: 34px;
    flex: none;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    color: var(--text-secondary);
  }
  .icon-btn:hover {
    background: var(--bg-secondary);
    color: var(--text);
  }
  .layout-select select {
    height: 30px;
    max-width: 112px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: transparent;
    color: var(--text-secondary);
    padding: 0 4px;
    font-size: 11px;
    outline: none;
  }
  .app-main {
    flex: 1;
    overflow: auto;
    padding: 12px 16px 18px;
    background: var(--bg-secondary);
  }
  .tab-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 10px;
  }
  .tab-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--bg);
    padding: 3px 10px;
    font-size: 12px;
  }
  .tab-pill-active {
    border-color: var(--primary);
    background: var(--primary);
    color: #fff;
  }
  .tab-close {
    opacity: 0.7;
  }
  .tab-close:hover {
    opacity: 1;
  }
  .tab-action {
    font-size: 11px;
    text-decoration: underline;
    color: var(--text-secondary);
  }
  .tab-action:hover {
    color: var(--primary);
  }
  @media (max-width: 640px) {
    .app-main {
      padding: 10px;
    }
  }
</style>