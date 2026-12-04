<script lang="ts">
  /**
   * 设置中心：5 个单对象配置 + 4 个列表型配置。
   *
   * 每项打开独立路由，复用通用 `[...type]` 的 configMode / 列表页，避免重复实现表单。
   */
  import { t } from '#lib/utils/i18n.ts';
  import { siteTitle } from '#lib/stores/app.ts';
  import Icon from '#lib/components/Icon.svelte';

  interface SettingItem {
    path: string;
    title: string;
    description: string;
    icon: string;
    kind: 'object' | 'list';
  }

  const objectItems: SettingItem[] = [
    { path: '/Admin/Core', title: $t('基础设置'), description: $t('应用名称、版权、备案与默认首页'), icon: 'setting', kind: 'object' },
    { path: '/Admin/Cube', title: $t('魔方设置'), description: $t('皮肤、上传、文件管理与站点行为'), icon: 'grid', kind: 'object' },
    { path: '/Admin/Sys', title: $t('系统设置'), description: $t('开发模式、日志、缓存与安全策略'), icon: 'monitor', kind: 'object' },
    { path: '/Admin/XCode', title: $t('数据设置'), description: $t('数据库迁移、SQL 日志与实体缓存'), icon: 'database', kind: 'object' },
    { path: '/Admin/Star', title: $t('星尘设置'), description: $t('APM 上报、应用标识与采样'), icon: 'star', kind: 'object' },
  ];

  const listItems: SettingItem[] = [
    { path: '/Admin/MailConfig', title: $t('邮件配置'), description: $t('SMTP 服务器、发件人与模板'), icon: 'mail', kind: 'list' },
    { path: '/Admin/SmsConfig', title: $t('短信配置'), description: $t('短信通道、签名与模板'), icon: 'phone', kind: 'list' },
    { path: '/Admin/OAuthConfig', title: $t('OAuth 配置'), description: $t('第三方登录应用与回调'), icon: 'shield', kind: 'list' },
    { path: '/Admin/Parameter', title: $t('参数配置'), description: $t('系统参数、值集与运行时开关'), icon: 'list', kind: 'list' },
  ];
</script>

<svelte:head>
  <title>{$t('设置中心')} - {$siteTitle}</title>
</svelte:head>

<div class="settings-page">
  <div class="mb-5">
    <h1 class="text-xl font-bold">{$t('设置中心')}</h1>
    <p class="mt-1 text-xs" style="color: var(--text-secondary)">
      {$t('{0} 个单对象配置 · {1} 个列表型配置 · 保存后立即生效', objectItems.length, listItems.length)}
    </p>
  </div>

  <section class="mb-6">
    <h2 class="mb-2 text-sm font-semibold">{$t('单对象配置')}</h2>
    <div class="setting-grid">
      {#each objectItems as item (item.path)}
        <a class="setting-tile" href={item.path} data-testid="setting-{item.path}">
          <span class="tile-icon"><Icon name={item.icon} class="h-5 w-5" /></span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">{$t(item.title)}</span>
            <span class="mt-0.5 block text-xs" style="color: var(--text-secondary)">{item.description}</span>
            <span class="mt-1 block font-mono text-[10px]" style="color: var(--text-secondary)">{item.path}</span>
          </span>
          <span class="text-xs" style="color: var(--text-secondary)">→</span>
        </a>
      {/each}
    </div>
  </section>

  <section>
    <h2 class="mb-2 text-sm font-semibold">{$t('列表型配置')}</h2>
    <div class="setting-grid">
      {#each listItems as item (item.path)}
        <a class="setting-tile" href={item.path} data-testid="setting-{item.path}">
          <span class="tile-icon"><Icon name={item.icon} class="h-5 w-5" /></span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">{$t(item.title)}</span>
            <span class="mt-0.5 block text-xs" style="color: var(--text-secondary)">{item.description}</span>
            <span class="mt-1 block font-mono text-[10px]" style="color: var(--text-secondary)">{item.path}</span>
          </span>
          <span class="text-xs" style="color: var(--text-secondary)">→</span>
        </a>
      {/each}
    </div>
  </section>

  <div class="mt-6 flex flex-wrap gap-2">
    <a class="btn btn-outline btn-sm" href="/admin/tools">{$t('系统工具')}</a>
    <a class="btn btn-outline btn-sm" href="/admin/role">{$t('角色权限')}</a>
    <a class="btn btn-outline btn-sm" href="/notify">{$t('消息中心')}</a>
  </div>
</div>

<style>
  .settings-page {
    max-width: 1080px;
  }
  .setting-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 10px;
  }
  .setting-tile {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg);
    padding: 12px;
    color: var(--text);
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .setting-tile:hover {
    border-color: var(--primary);
    box-shadow: var(--shadow-card);
  }
  .tile-icon {
    display: grid;
    height: 34px;
    width: 34px;
    flex: none;
    place-items: center;
    border-radius: 9px;
    background: var(--bg-secondary);
    color: var(--text-secondary);
  }
  .setting-tile:hover .tile-icon {
    background: var(--primary-weak);
    color: var(--primary);
  }
</style>
