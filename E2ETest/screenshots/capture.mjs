/**
 * README 界面截图采集脚本（Svelte 皮肤）
 *
 * 用法：
 *   1. cd NewLife.Cube.Svelte/web && pnpm install && pnpm build
 *   2. dotnet build UserCenter/UserCenter.csproj -c Debug（wwwroot 需嵌入 DLL）
 *   3. 启动 UserCenter：http://localhost:7125（admin/admin，SQLite 自动建库）
 *   4. cd E2ETest && pnpm install && pnpm exec playwright install chromium
 *   5. node screenshots/capture.mjs
 *
 * 产物：Doc/screenshots/{zh-CN,en-US}/{login,workbench,list,form,user-center,ai-assistant,dark,mobile}.png
 * 桌面 1728×900，移动端 390×844，deviceScaleFactor=1；各语言按 README 插入脚本约定命名。
 *
 * 说明：皮肤静态文案为简体中文，语言开关只影响后端菜单/元数据；
 * en-US 套使用真实 Accept-Language 采集（菜单、KPI、列名随语言变化），不复制中文图。
 * 薄宿主已移除演示实体，列表/表单改用真实的用户与字典参数实体；
 * 演示用户通过实体接口写入（主键由数据库分配高位值），截图完成后清理。
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
const OUT_ROOT = path.join(REPO_ROOT, 'Doc', 'screenshots');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:7125';
const LANGS = (process.env.SHOT_LANGS || 'zh-CN,en-US').split(',').map((s) => s.trim()).filter(Boolean);
const LANG_KEY = 'cube-language';
const THEME_KEY = 'cube-svelte.theme';
const DESKTOP = { width: 1728, height: 900 };
const MOBILE = { width: 390, height: 844 };

// 演示账号用 demo. 前缀，避免与真实账号冲突；旧版本脚本按中文姓名写入的数据一并清理
const SEED_USERS = [
  { Name: 'demo.zhangming', Password: 'e2e12345', DisplayName: '张明', Sex: 1, Age: 28, Mobile: '13800000001', Enable: true },
  { Name: 'demo.lijing', Password: 'e2e12345', DisplayName: '李静', Sex: 2, Age: 32, Mobile: '13800000002', Enable: true },
  { Name: 'demo.wanghao', Password: 'e2e12345', DisplayName: '王浩', Sex: 1, Age: 35, Mobile: '13800000003', Enable: true },
  { Name: 'demo.zhaoxue', Password: 'e2e12345', DisplayName: '赵雪', Sex: 2, Age: 26, Mobile: '13800000004', Enable: true },
];
const SEED_NAMES = [...SEED_USERS.map((user) => user.Name), '张明', '李静', '王浩', '赵雪'];

const AI_ANSWER = {
  'zh-CN': [
    '## 用户数据概览',
    '',
    '当前列表共 **4** 名用户，平均年龄 30.3 岁，全部处于启用状态。',
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    '| 用户总数 | 4 |',
    '| 平均年龄 | 30.3 |',
    '| 启用比例 | 100% |',
    '',
    '> 建议按角色与部门维度继续下钻，定位长期未登录账号。',
  ].join('\n'),
  'en-US': [
    '## User overview',
    '',
    'The current list has **4** users, average age 30.3, all enabled.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    '| Users | 4 |',
    '| Average age | 30.3 |',
    '| Enabled | 100% |',
    '',
    '> Drill down by role and department to find accounts that have not signed in for a long time.',
  ].join('\n'),
};

const log = (...args) => console.log('[shots]', ...args);

async function settle(page, ms = 600) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}

/** 隐藏加载失败的图片，避免截图出现破图占位 */
async function hideBrokenImages(page) {
  await page
    .evaluate(() => {
      document.querySelectorAll('img').forEach((img) => {
        if (!img.complete || img.naturalWidth === 0) img.style.visibility = 'hidden';
      });
    })
    .catch(() => {});
}

async function shot(page, dir, name, clip) {
  await hideBrokenImages(page);
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled', ...(clip ? { clip } : {}) });
  const size = fs.statSync(file).size;
  log(`${path.basename(path.dirname(file))}/${name}.png ${(size / 1024).toFixed(0)} KB`);
  return { name, file, size };
}

async function login(page) {
  await page.goto('/login');
  await page.getByPlaceholder(/请输入用户名|Enter the username/).waitFor({ timeout: 30000 });
  await settle(page, 700);
  await page.getByPlaceholder(/请输入用户名|Enter the username/).fill('admin');
  await page.getByPlaceholder(/请输入密码|Enter the password/).fill('admin');
  await page.getByRole('button', { name: /^(登录|Sign in)$/ }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30000 });
  await page
    .getByRole('heading', { level: 2 })
    .filter({ hasText: /(早上好|中午好|下午好|晚上好|夜深了|Good morning|Good noon|Good afternoon|Good evening|Late night)/ })
    .waitFor({ timeout: 30000 });
  await settle(page, 1200);
}

/** 关闭除当前页外的标签页，保持主图干净 */
async function closeOtherTabs(page) {
  const strip = page.getByTestId('tab-strip');
  if (!(await strip.isVisible().catch(() => false))) return;
  const button = strip.getByRole('button', { name: /关闭其它|Close others/ });
  if (await button.count()) {
    await button.click();
    await page.waitForTimeout(250);
  }
}

/** 隐藏次要列，避免 1728 宽度下表格横向溢出、操作列被挤出 */
const HIDE_COLUMN_LABELS = ['编号', 'Id', '头像', 'Avatar', '邮件', 'Mail', '手机', 'Mobile', '地区', 'Area', '角色组', 'Role Group', '部门', 'Department', '登录次数', 'Login Count', '最后登录', 'Last Login', '在线时间', 'Online Time'];
async function hideExtraColumns(page) {
  const trigger = page.getByTestId('column-setting-trigger');
  if ((await trigger.count()) === 0) return;
  await trigger.click();
  const panel = page.getByTestId('column-setting-panel');
  await panel.waitFor({ timeout: 10000 });
  for (const label of HIDE_COLUMN_LABELS) {
    const row = panel.locator('.column-row').filter({ hasText: label }).first();
    if (!(await row.count())) continue;
    const checkbox = row.locator('input[type="checkbox"]').first();
    if (await checkbox.isChecked()) await checkbox.uncheck();
  }
  const close = panel.locator('.drawer-head button').last();
  if (await close.count()) await close.click();
  else await trigger.click();
  await page.waitForTimeout(250);
}

/** 通过实体接口准备干净的演示用户数据 */
async function seed(page) {
  await cleanupSeed(page);
  for (const user of SEED_USERS) {
    const res = await page.request.post('/api/Admin/User', { data: user });
    if (!res.ok()) log(`seed failed: ${user.Name} HTTP ${res.status()}`);
  }
}

/** 删除演示用户（含旧版脚本写入的中文姓名数据） */
async function cleanupSeed(page) {
  const list = await page.request.get('/api/Admin/User?pageIndex=0&pageSize=200');
  if (!list.ok()) return;
  const json = await list.json();
  const data = json?.data;
  const rows = Array.isArray(data) ? data : (data?.rows ?? []);
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = row?.name ?? row?.Name;
    if (row?.id != null && SEED_NAMES.includes(name)) await page.request.delete(`/api/Admin/User/${row.id}`);
  }
}

/** 在字典参数新增弹窗中填入演示内容（占位符随语言变化，中英文都尝试） */
async function fillParameterForm(page, dialog, lang) {
  const demo = lang === 'en-US'
    ? { category: 'Demo', longValue: 'A demo long text shown in the dictionary parameter form.' }
    : { category: '演示', longValue: '这是一段用于界面截图演示的字典参数长文本，展示多行输入控件。' };
  const fill = async (labels, value) => {
    for (const label of labels) {
      const input = dialog.getByPlaceholder(label);
      if (await input.count()) {
        await input.first().fill(value);
        return;
      }
    }
  };
  await fill(['请输入类别', 'EnterCategory'], demo.category);
  await fill(['请输入名称', 'EnterName'], 'DemoGreeting');
  await fill(['请输入数值', 'EnterValue'], 'Hello Cube');
  await fill(['请输入长数值', 'EnterLong Value'], demo.longValue);

  const kind = dialog.locator('select').last();
  if (await kind.count()) {
    const options = await kind.locator('option').evaluateAll((els) => els.map((e) => ({ value: e.value, text: e.textContent })));
    const normal = options.find((option) => /普通|Normal/i.test(option.text || '')) ?? options.find((option) => option.value !== '');
    if (normal) await kind.selectOption(normal.value);
  }

  const enable = dialog.locator('input[type="checkbox"], button[role="switch"]').first();
  if (await enable.count()) await enable.check({ force: true });
}

/** 开启站点 AI 总开关（真实写入 CubeSetting，而不是只 mock /Cube/Site） */
async function enableAi(page) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return;
  const json = await res.json();
  if (json?.data && json.data.aiSwitch !== true) {
    json.data.aiSwitch = true;
    const put = await page.request.put('/api/Admin/Cube', { data: json.data });
    if (!put.ok()) log(`enable AI failed: HTTP ${put.status()}`);
  }
}

/** mock POST /Ai/AiChat 的 SSE 流，避免依赖真实大模型 */
async function mockAi(page, lang) {
  await page.route('**/Ai/AiChat', async (route) => {
    const events = [
      { type: 'message_start', messageId: 0 },
      { type: 'tool_call_start', toolCallId: 't1', name: 'query_data' },
      { type: 'tool_call_done', toolCallId: 't1', name: 'query_data', result: '{"count":4}' },
      { type: 'content_delta', content: AI_ANSWER[lang] ?? AI_ANSWER['zh-CN'] },
      { type: 'message_done', messageId: 0 },
    ];
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      body: events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    });
  });
}

/** 等待工作台监控曲线至少两个点，避免截到空白曲线 */
async function waitMonitorPoints(page) {
  await page
    .waitForFunction(
      () =>
        Array.from(document.querySelectorAll('svg polyline')).some(
          (el) => ((el.getAttribute('points') || '').trim().split(/\s+/).length >= 2),
        ),
      null,
      { timeout: 25000 },
    )
    .catch(() => {});
  await settle(page, 600);
}

async function captureLanguage(browser, lang) {
  const dir = path.join(OUT_ROOT, lang);
  fs.mkdirSync(dir, { recursive: true });

  const context = await browser.newContext({
    baseURL: BASE,
    viewport: DESKTOP,
    locale: lang,
    deviceScaleFactor: 1,
    ignoreHTTPSErrors: true,
  });
  await context.addInitScript(([langKey, themeKey, value, theme]) => {
    try {
      localStorage.setItem(langKey, value);
      localStorage.setItem(themeKey, theme);
    } catch {
      /* ignore */
    }
  }, [LANG_KEY, THEME_KEY, lang, 'light']);
  const page = await context.newPage();
  const shots = [];

  try {
    // 01 登录页（分栏布局，整屏截图体现左侧品牌区）
    await page.goto('/login');
    await page.getByPlaceholder(/请输入用户名|Enter the username/).waitFor({ timeout: 30000 });
    await settle(page, 900);
    shots.push(await shot(page, dir, 'login'));

    // 02 工作台（等监控曲线出现至少两个点）
    await login(page);
    await waitMonitorPoints(page);
    shots.push(await shot(page, dir, 'workbench'));

    // 03 用户列表（先写入演示数据）
    await seed(page);
    await page.goto('/Admin/User');
    await page.getByTestId('data-table').waitFor({ timeout: 30000 });
    await page.locator('[data-testid="data-table"] tbody tr[data-row-key]').first().waitFor({ timeout: 15000 });
    await closeOtherTabs(page);
    await hideExtraColumns(page);
    await settle(page, 800);
    shots.push(await shot(page, dir, 'list'));

    // 04 新增表单：字典参数字段少且覆盖开关、下拉、多行文本
    await page.goto('/Admin/Parameter');
    await page.getByTestId('data-table').waitFor({ timeout: 30000 });
    await closeOtherTabs(page);
    await page.getByTestId('add-button').click();
    const formModal = page.getByTestId('form-modal');
    await formModal.waitFor({ timeout: 15000 });
    await fillParameterForm(page, formModal, lang);
    await page.mouse.move(0, 0);
    await settle(page, 700);
    shots.push(await shot(page, dir, 'form'));
    await formModal.getByRole('button', { name: /取消|Cancel/ }).click();
    await page.waitForTimeout(300);

    // 05 用户中心（个人资料）
    await page.goto('/account/profile');
    await page.getByTestId('profile-save').waitFor({ timeout: 20000 });
    await closeOtherTabs(page);
    await settle(page, 800);
    shots.push(await shot(page, dir, 'user-center'));

    // 06 AI 助手（真实开启 AISwitch 后刷新站点配置，再 mock SSE 回答）
    await page.goto('/Admin/User');
    await page.getByTestId('data-table').waitFor({ timeout: 30000 });
    await closeOtherTabs(page);
    await enableAi(page);
    await mockAi(page, lang);
    await page.reload();
    await page.getByTestId('data-table').waitFor({ timeout: 30000 });
    await closeOtherTabs(page);
    await hideExtraColumns(page);
    await page.getByTestId('ai-fab').click();
    const panel = page.getByTestId('ai-panel');
    await panel.waitFor({ timeout: 15000 });
    await page.getByTestId('ai-input').fill(lang === 'en-US' ? 'Analyze the user list' : '分析当前用户数据');
    await page.getByTestId('ai-send').click();
    await panel.getByText(lang === 'en-US' ? 'User overview' : '用户数据概览').waitFor({ timeout: 15000 });
    await panel.locator('.ai-tool-done').first().waitFor({ timeout: 15000 }).catch(() => {});
    await settle(page, 800);
    shots.push(await shot(page, dir, 'ai-assistant'));
    await panel.getByTitle(/收起|Collapse/).click();
    await page.waitForTimeout(300);

    // 07 深色主题（列表页）
    await page.getByTestId('theme-toggle').click();
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'), null, { timeout: 5000 }).catch(() => {});
    await page.mouse.move(0, 0);
    await settle(page, 600);
    shots.push(await shot(page, dir, 'dark'));
  } finally {
    await cleanupSeed(page).catch(() => {});
    await context.close();
  }

  // 08 移动端首页
  const mobileContext = await browser.newContext({
    baseURL: BASE,
    viewport: MOBILE,
    locale: lang,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  await mobileContext.addInitScript(([langKey, themeKey, value, theme]) => {
    try {
      localStorage.setItem(langKey, value);
      localStorage.setItem(themeKey, theme);
    } catch {
      /* ignore */
    }
  }, [LANG_KEY, THEME_KEY, lang, 'light']);
  const mobilePage = await mobileContext.newPage();
  await login(mobilePage);
  await settle(mobilePage, 1200);
  shots.push(await shot(mobilePage, dir, 'mobile'));
  await mobileContext.close();

  return shots;
}

(async () => {
  const browser = await chromium.launch();
  const all = [];
  try {
    for (const lang of LANGS) {
      log(`语言：${lang}`);
      all.push(...(await captureLanguage(browser, lang)));
    }
  } finally {
    await browser.close();
  }
  const total = all.reduce((sum, item) => sum + item.size, 0);
  log(`完成：${all.length} 张，合计 ${(total / 1024 / 1024).toFixed(2)} MB`);
})();
