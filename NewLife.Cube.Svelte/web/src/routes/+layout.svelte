<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import {
    closeAllTabs,
    closeOtherTabs,
    closeTab,
    createTab,
    openTab,
    shouldAutoCollapseSidebar,
    type MenuItem,
    type TabItem,
  } from '@newlifex/cube';
  import { collapsed, darkMode, siteConfig, siteTitle } from '$lib/stores/app';
  import { user, menus, displayName, avatar, tenants, fetchUserInfo, fetchMenus, logout, switchTenant } from '$lib/stores/user';
  import { getApi } from '$lib/api';
  import { isAuthPath, buildLoginLocation } from '$lib/utils/redirect';
  import { findMenuChain, filterMenus, menuHref } from '$lib/utils/menu';
  import MenuSearch from '$lib/components/MenuSearch.svelte';
  import LanguageSwitch from '$lib/components/LanguageSwitch.svelte';
  import AiAssistant from '$lib/components/AiAssistant.svelte';
  import ToastHost from '$lib/components/ToastHost.svelte';
  import '../app.css';

  const TABS_KEY = 'cube-svelte.tabs';
  const authPage = $derived(isAuthPath(page.url.pathname));

  let openKeys: Record<string, boolean> = $state({});
  let showUser = $state(false);
  let isNarrow = $state(false);
  let mobileOpen = $state(false);
  let menuSearchOpen = $state(false);
  let menuKeyword = $state('');
  let ready = $state(false);

  // --- 多标签页 ---
  let tabs: TabItem[] = $state([]);
  let activeTabId = $state('');

  function loadTabs() {
    try {
      const raw = localStorage.getItem(TABS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as TabItem[];
      if (Array.isArray(parsed)) tabs = parsed.filter((item) => item?.id && item?.fullPath);
    } catch {
      /* ignore */
    }
  }

  function saveTabs() {
    try {
      localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
    } catch {
      /* ignore */
    }
  }

  // 必须在首个同步 effect 覆盖 localStorage 之前读取已持久化标签页
  if (typeof window !== 'undefined') loadTabs();

  // 路由切换后关闭抽屉
  $effect(() => {
    page.url.pathname;
    mobileOpen = false;
    showUser = false;
  });

  // 同步标签页：标题优先取菜单链，其次固定页面名，最后路径
  const PAGE_TITLES: Record<string, string> = {
    '/': '首页',
    '/account/profile': '个人资料',
    '/account/security': '安全设置',
  };
  $effect(() => {
    if (authPage) return;
    const path = page.url.pathname;
    const fullPath = path + page.url.search;
    const chain = findMenuChain($menus, path);
    const title = chain.length
      ? chain[chain.length - 1].displayName || chain[chain.length - 1].name
      : PAGE_TITLES[path] || path;
    const tab = createTab(path, fullPath, title);
    // 已存在且标题未变时不再写回，避免 effect 自触发导致更新深度超限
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
    goto(tab.fullPath);
  }

  function closeTabAndNavigate(id: string) {
    const result = closeTab(tabs, id, activeTabId);
    tabs = result.tabs;
    saveTabs();
    if (result.nextActiveId) {
      activeTabId = result.nextActiveId;
      const next = result.tabs.find((t) => t.id === result.nextActiveId);
      if (next) goto(next.fullPath);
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
      goto(home.fullPath);
    }
  }

  function toggleKey(key: string) {
    openKeys[key] = !openKeys[key];
  }

  async function handleLogout() {
    await logout();
    goto('/login');
  }

  async function handleTenant(tenantId: number) {
    showUser = false;
    if (await switchTenant(tenantId)) {
      window.location.reload();
    }
  }

  const filteredMenus = $derived(filterMenus($menus, menuKeyword));

  function onMenuSearchSelect(item: MenuItem) {
    goto(menuHref(item.url));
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
    try {
      const siteRes = await getApi().site.getSite();
      if (siteRes?.data) siteConfig.set(siteRes.data);
    } catch {
      /* ignore */
    }

    if (!authPage) {
      await fetchUserInfo();
      if (!getApi().tokenManager.getToken()) {
        const target = page.url.pathname + page.url.search;
        const login = buildLoginLocation(target);
        await goto(login.redirect ? `${login.path}?redirect=${encodeURIComponent(login.redirect)}` : login.path, { replaceState: true });
        return;
      }
      await fetchMenus();
    }
    ready = true;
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

  onDestroy(() => window.removeEventListener('resize', syncResponsive));
</script>

{#if authPage}
  <slot />
{:else}
  <div class="flex h-screen overflow-hidden">
    <!-- Sidebar（宽屏） -->
    {#if !isNarrow}
      <aside class="flex flex-col overflow-y-auto transition-all duration-300"
        style="width: {$collapsed ? '64px' : '240px'}; background: var(--bg-sidebar)">
        <div class="flex min-h-14 items-center border-b border-white/10 px-4 py-2 text-sm font-bold leading-tight text-white">
          {#if !$collapsed}<span class="break-words" title={$siteTitle}>{$siteTitle}</span>{/if}
        </div>
        {#if !$collapsed}
          <div class="px-3 py-2">
            <input
              class="w-full rounded border border-white/15 bg-white/10 px-2 py-1 text-xs text-white placeholder-white/50 outline-none"
              placeholder="搜索菜单 (Ctrl+K)"
              bind:value={menuKeyword}
              data-testid="sidebar-menu-search"
            />
          </div>
        {/if}
        <nav class="flex-1 py-2">
          {#each filteredMenus as item}
            {#if item.children?.length}
              <div>
                <button class="flex w-full items-center px-4 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white/10"
                  onclick={() => toggleKey(item.name ?? '')}>
                  <span class="flex-1 text-left">{item.displayName || item.name}</span>
                  {#if !$collapsed}
                    <svg class="h-4 w-4 transition-transform" class:rotate-90={openKeys[item.name ?? '']} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                    </svg>
                  {/if}
                </button>
                {#if (openKeys[item.name ?? ''] || menuKeyword.trim()) && !$collapsed}
                  {#each item.children as child}
                    <a href={menuHref(child.url)} class="flex items-center py-2 pl-10 pr-4 text-sm text-gray-400 transition-colors hover:bg-white/10 hover:text-white {page.url.pathname === menuHref(child.url) ? 'bg-white/10 text-white' : ''}">
                      {child.displayName || child.name}
                    </a>
                  {/each}
                {/if}
              </div>
            {:else}
              <a href={menuHref(item.url)} class="flex items-center px-4 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white/10 {page.url.pathname === menuHref(item.url) ? 'bg-white/10 text-white' : ''}">
                {item.displayName || item.name}
              </a>
            {/if}
          {/each}
        </nav>
      </aside>
    {/if}

    <!-- Sidebar（窄屏抽屉） -->
    {#if isNarrow && mobileOpen}
      <div class="fixed inset-0 z-40 flex">
        <button type="button" aria-label="关闭菜单" class="absolute inset-0 bg-black/40" onclick={() => (mobileOpen = false)}></button>
        <aside class="relative z-50 flex w-60 flex-col overflow-y-auto shadow-lg" style="background: var(--bg-sidebar)">
          <div class="flex min-h-14 items-center justify-between gap-2 border-b border-white/10 px-4 py-2 text-sm font-bold leading-tight text-white">
            <span class="break-words" title={$siteTitle}>{$siteTitle}</span>
            <button type="button" class="text-white/80 hover:text-white" onclick={() => (mobileOpen = false)}>✕</button>
          </div>
          <div class="px-3 py-2">
            <input class="w-full rounded border border-white/15 bg-white/10 px-2 py-1 text-xs text-white placeholder-white/50 outline-none" placeholder="搜索菜单" bind:value={menuKeyword} />
          </div>
          <nav class="flex-1 py-2">
            {#each filteredMenus as item}
              {#if item.children?.length}
                <div>
                  <button class="flex w-full items-center px-4 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white/10"
                    onclick={() => toggleKey(item.name ?? '')}>
                    <span class="flex-1 text-left">{item.displayName || item.name}</span>
                    <svg class="h-4 w-4 transition-transform" class:rotate-90={openKeys[item.name ?? '']} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  {#if openKeys[item.name ?? ''] || menuKeyword.trim()}
                    {#each item.children as child}
                      <a href={menuHref(child.url)} class="flex items-center py-2 pl-10 pr-4 text-sm text-gray-400 transition-colors hover:bg-white/10 hover:text-white">
                        {child.displayName || child.name}
                      </a>
                    {/each}
                  {/if}
                </div>
              {:else}
                <a href={menuHref(item.url)} class="flex items-center px-4 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white/10">
                  {item.displayName || item.name}
                </a>
              {/if}
            {/each}
          </nav>
        </aside>
      </div>
    {/if}

    <!-- Main -->
    <div class="flex flex-1 flex-col overflow-hidden">
      <!-- Header -->
      <header class="flex h-14 items-center gap-1 border-b px-3" style="border-color: var(--border); background: var(--bg)">
        <button class="rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="切换侧边栏" onclick={() => (isNarrow ? (mobileOpen = true) : collapsed.update((v) => !v))}>
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        <button
          type="button"
          class="ml-1 flex items-center gap-2 rounded border px-2.5 py-1.5 text-xs sm:text-sm"
          style="border-color: var(--border); color: var(--text-secondary)"
          title="搜索菜单 (Ctrl+K)"
          onclick={() => (menuSearchOpen = true)}
          data-testid="menu-search-trigger"
        >
          <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" /></svg>
          <span class="hidden sm:inline">搜索菜单</span>
          <kbd class="hidden rounded border px-1 text-[10px] sm:inline" style="border-color: var(--border)">Ctrl K</kbd>
        </button>

        <div class="flex-1"></div>

        <button class="rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800" title="刷新当前页" aria-label="刷新" onclick={() => window.location.reload()}>
          <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
        </button>

        <LanguageSwitch options={$siteConfig?.language?.options} current={$siteConfig?.language?.current} locked={$siteConfig?.language?.locked} />

        <!-- Dark mode toggle -->
        <button class="rounded p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="切换深浅主题" onclick={() => darkMode.update((v) => !v)} data-testid="theme-toggle">
          {#if $darkMode}
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>
          {:else}
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>
          {/if}
        </button>

        <!-- User -->
        <div class="relative ml-1">
          <button class="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800" onclick={() => (showUser = !showUser)} data-testid="user-menu">
            <span class="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-indigo-600 text-xs font-semibold text-white">
              {#if $avatar}
                <img src={$avatar} alt="" class="h-7 w-7 object-cover" />
              {:else}
                {($displayName || 'U').charAt(0)}
              {/if}
            </span>
            <span class="max-w-32 truncate text-sm">{$displayName}</span>
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </button>
          {#if showUser}
            <button type="button" class="fixed inset-0 z-40 cursor-default" aria-label="关闭用户菜单" onclick={() => (showUser = false)}></button>
            <div class="absolute right-0 top-full z-50 mt-1 w-48 rounded-md border shadow-lg" style="background: var(--bg); border-color: var(--border)">
              <a class="block px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-800" href="/account/profile">个人资料</a>
              <a class="block px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-800" href="/account/security">安全设置</a>
              {#if $tenants.length}
                <div class="border-t px-4 py-1.5 text-xs" style="border-color: var(--border); color: var(--text-secondary)">切换租户</div>
                {#each $tenants as tenant}
                  <button class="block w-full px-4 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800" onclick={() => handleTenant(tenant.id)}>
                    {tenant.name || tenant.code}（{tenant.id === 0 ? '管理后台' : '租户'}）
                  </button>
                {/each}
              {/if}
              <div class="border-t" style="border-color: var(--border)"></div>
              <button class="block w-full px-4 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800" onclick={handleLogout}>退出登录</button>
            </div>
          {/if}
        </div>
      </header>

      <!-- Content -->
      <main class="flex-1 overflow-auto p-3 sm:p-6" style="background: var(--bg-secondary)">
        {#if tabs.length > 1}
          <div class="mb-3 flex flex-wrap items-center gap-2" data-testid="tab-strip">
            {#each tabs as t}
              <span
                class="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm"
                style={t.id === activeTabId ? 'border-color: var(--primary); background: var(--primary); color: #fff' : 'border-color: var(--border)'}
              >
                <button type="button" onclick={() => activateTab(t)}>{t.title}</button>
                {#if t.closable}
                  <button type="button" class="text-xs" aria-label="关闭标签" onclick={() => closeTabAndNavigate(t.id)}>×</button>
                {/if}
              </span>
            {/each}
            <button type="button" class="text-sm underline" onclick={closeOthers}>关闭其它</button>
            <button type="button" class="text-sm underline" onclick={closeAll}>关闭全部</button>
          </div>
        {/if}
        {#if !ready}
          <p class="py-16 text-center text-sm" style="color: var(--text-secondary)">正在加载…</p>
        {:else}
          <slot />
        {/if}
      </main>
    </div>
  </div>

  <MenuSearch bind:open={menuSearchOpen} menus={$menus} onSelect={onMenuSearchSelect} onClose={() => (menuSearchOpen = false)} />
  <AiAssistant />
{/if}

<ToastHost />
