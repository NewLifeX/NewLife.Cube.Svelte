# Svelte 皮肤设计说明

> 版本：v1.0 | 日期：2026-12-04
> 设计稿：[Svelte-设计稿.html](Svelte-设计稿.html)（单文件，九屏，可离线双击预览；CDN 资源需联网）
> 规格依据：主仓库 `NewLife.Cube/Doc/UI设计/设计稿/README.md`、`NewLife.Cube/Doc/UI设计/皮肤功能清单.md`、`NewLife.Cube/Doc/UI设计/皮肤完成度对比报告.md`（与 Svelte 仓库并列的 Cube 主仓库文档）
> 仓库现状：[功能清单](../../../功能清单.md)、[架构设计](../../../架构设计.md)


> **版本更新（2026-12-04）**：仓库已升级 svelte **5.60.0**、@sveltejs/kit **2.70 → 3.4.1**、@sveltejs/vite-plugin-svelte **7.3.3**、adapter-static **4.0.1**、vite **8.4.1**、TypeScript **6.0.3**、tailwindcss **4.3.5**、echarts **6.1.0**、vitest **5.1.2**；设计稿 Tailwind CDN 固定为 4.3.5。
> - 迁移要点：svelte.config.js 并入 Vite 插件、$lib → #lib（package.json imports）、goto({ replaceState }) → { replace }。
> - 验证：pnpm build 通过、svelte-check 0 error、55 个单测通过。

## 1. 概述与定位

**结论**：Svelte 皮肤是三代 SPA 皮肤里“登录与账号”最强、但“通知与系统特殊页”最弱的一档。本设计稿按九屏基线把已有强项画成可评审的规格，并把缺口逐项补全，作为后续实现的唯一视觉依据。

当前完成度（2026-12-03 对比报告，按代码取证）：

| 模块 | 得分 | 判断 |
|------|-----:|------|
| A 登录与账号 | **94%** | 全皮肤最高；MFA、OAuth 回跳、SSO、激活、找回均较完整 |
| B 壳层与导航 | 65% | 缺面包屑、`icon` / `newWindow` / `visible` 处理 |
| C 列表页 | 62% | 搜索缺多选、数值区间、地区、LOV；表格缺行底色、彩色文字、虚拟列 |
| D 表单与详情 | 75% | 基础控件与配置页可用，完整 ItemType 与附件仍可加强 |
| E 工作台 | 67% | 渲染与布局已通，AI 诊断未做 |
| F 通知 | **0%** | 铃铛、消息中心、SSE、移动设备全部缺失 |
| G 个人中心与安全 | 83% | 资料、改密、MFA、注销已有，换绑与第三方解绑需补齐 |
| H 系统管理特殊页 | 36% | 仅通用实体页与 configMode；权限树、角色分配、设置中心、文件管理缺失 |
| I AI 助手 | **100%** | 悬浮球、SSE、工具调用、表单填充均完整 |
| J 多语言、体验与安全 | 70% | 界面静态中文、`html lang` 固定、无 RTL |
| **总评** | **63.3%** | P0 69.0%，CFG 92.9% |

设计定位：

- **保留强项**：A 登录全域（含 MFA / OAuth / SSO）与 I AI 助手按现状画，不降级。
- **补齐断层**：F 通知域与 H 系统特殊页按 P1 完整规格设计，先解决“有没有”，再追求效率。
- **列表与导航做“一步补齐”**：C-02 / C-03 / B-02 / J-01 是共享包已具备、皮肤只需接线的能力，优先做。
- **不发明接口**：设计稿注释只引用现有端点；共享包未封装的接口在落地时补请求层，不改后端契约。

## 2. 技术栈与版本

### 2.1 设计稿目标（评审基线）

| 项 | 版本 | 用途 |
|----|------|------|
| Svelte | 5.60（目标） | Runes（`$state` / `$derived` / `$effect` / `$props`） |
| SvelteKit | 3.x 最新稳定（目标） | 路由、静态适配、`$app/state` |
| Tailwind CSS | 4.3（目标） | 令牌映射与工具类 |
| Vite | 随 SvelteKit | 构建 |
| ECharts | 6.1.0（设计稿 CDN） | 工作台监控、列表图表 |
| FontAwesome | 6.7.2（设计稿 CDN） | 图标 |
| 适配器 | `@sveltejs/adapter-static` | 嵌入 `wwwroot` |

### 2.2 仓库现状（落地基线）

| 项 | 当前版本 | 说明 |
|----|----------|------|
| Svelte | 5.55.7 | 已使用 Runes |
| SvelteKit | 2.70.2 | 已使用 `$app/state` |
| Tailwind CSS | 4.1 | `@tailwindcss/vite` + `app.css` |
| Vite | 6.4.3 | — |
| ECharts | 5.6 | 设计稿使用 6.1，仅图表配置兼容 |
| `@newlifex/cube` | 0.2.0（精确版本） | 认证、字段、列表、工作台、标签、词表 |
| `adapter-static` | 3.0.11 | 前端产物嵌入 DLL |

**取舍**：设计稿采用最新稳定版做视觉与交互基线，仓库按现有版本落地；升级 SvelteKit 3 / Tailwind 4.3 单独立项，不与本设计稿的功能补齐混在同一批提交。ECharts 6.1 仅用于设计稿渲染，生产仍用 5.6，升级时再统一。

## 3. 设计令牌

设计稿在 `:root` 定义令牌并逐项注释，暗色只覆盖变量。取值与仓库 [`web/src/app.css`](../../../../NewLife.Cube.Svelte/web/src/app.css) 对齐（`--primary`、`--bg`、`--bg-secondary`、`--bg-sidebar`、`--text`、`--text-secondary`、`--border`）。

### 3.1 颜色

| 令牌 | 浅色 | 暗色 | 用途 |
|------|------|------|------|
| `--primary` | `#6366f1` | `#818cf8` | 主按钮、选中态、链接、图表主线 |
| `--primary-hover` | `#4f46e5` | `#a5b4fc` | 悬停 |
| `--primary-weak` | `#eef2ff` | `rgba(129,140,248,.16)` | 选中底、标签底 |
| `--primary-text` | `#4338ca` | `#a5b4fc` | 主色文字（保证对比度） |
| `--success` | `#16a34a` | `#4ade80` | 启用、成功、在线 |
| `--warning` | `#f59e0b` | `#fbbf24` | 停用、待处理、密码将过期 |
| `--danger` | `#ef4444` | `#f87171` | 删除、锁定、高优先级告警 |
| `--info` | `#0ea5e9` | `#38bdf8` | 一般提示、系统消息 |
| `--bg-page` | `#f5f6fa` | `#0b1120` | 页面底 |
| `--bg-card` | `#ffffff` | `#111827` | 卡片 |
| `--bg-subtle` | `#f9fafb` | `#172033` | 表头、浅底区块 |
| `--bg-sidebar` | `#1e293b` | `#0b1120` | 深色侧栏 |
| `--border` | `#e5e7eb` | `#334155` | 细边框 |
| `--text-1` / `--text-2` / `--text-3` | `#0f172a` / `#64748b` / `#94a3b8` | `#f1f5f9` / `#94a3b8` / `#64748b` | 主文 / 次文 / 弱文 |

### 3.2 字体与排版

| 令牌 | 取值 | 用途 |
|------|------|------|
| `--font-sans` | `"PingFang SC", "Microsoft YaHei", system-ui, …` | 全局 |
| `--font-mono` | `ui-monospace, Consolas, …` | Id、地址、代码、Json |
| `--fs-page-title` | 20px | 页面标题 |
| `--fs-card-title` | 16px | 卡片标题 |
| `--fs-body` | 14px | 正文（表格降到 12px 以容纳列） |
| `--fs-caption` | 12px | 辅助说明 / 表头 |

### 3.3 间距、圆角与阴影

| 令牌 | 取值 | 用途 |
|------|------|------|
| `--sp-1` ~ `--sp-6` | 4 / 8 / 12 / 16 / 24 / 32px | Tailwind 4px 阶梯 |
| `--radius-sm` / `--radius` / `--radius-lg` | 4 / 8 / 12px | 标签 / 组件 / 容器；不超过 12px |
| `--radius-pill` | 999px | 胶囊、角标 |
| `--shadow-card` | `0 1px 2px rgba(15,23,42,.06)` | 卡片 |
| `--shadow-pop` | `0 20px 48px rgba(15,23,42,.18)` | 浮层、抽屉、对话框 |
| `--focus-ring` | `0 0 0 3px rgba(99,102,241,.28)` | 键盘焦点 |

**Tailwind 映射**：设计稿在 `@theme` 中把 `--color-primary`、`--color-card`、`--color-line`、`--color-ink`、`--color-muted` 指向上面的 CSS 变量；生产实现同样在 `app.css` 里扩展，不要另起一套色板。

## 4. 九屏说明

| # | 屏 | 锚点 | 覆盖编号 | 核心内容 |
|---|----|------|----------|----------|
| 1 | 登录与账号 | `#screen-login` | A-01 ~ A-08、J-01 | 密码/短信/邮箱登录、验证码、租户、OAuth、SSO；六个子流程卡：注册、找回、激活、MFA、OAuth 回跳、SSO；A-08 退出说明 |
| 2 | 壳层与导航 | `#screen-shell` | B-01 ~ B-10、J-02 | 深色侧栏 + 折叠 + 手机抽屉、面包屑、多标签、用户菜单、租户切换；菜单渲染规则、命令面板、主题/语言/布局、11 语词表与 RTL、侧栏三形态 |
| 3 | 列表页 | `#screen-list` | C-01 ~ C-13、J-02、J-04 | 查询区（多选/数值区间/地区/LOV/布尔）、工具栏、批量条、17 列表格（行底色/彩色文字/虚拟列）、统计行、列设置抽屉、图表、加载/空/错误、导入导出、危险确认 |
| 4 | 表单与详情 | `#screen-form` | D-01 ~ D-06、J-02、J-04 | 分组表单、必填与 fieldErrors、LOV/地区/时长/图片/文件/Markdown/Json/颜色/图标、未保存确认、详情预览、站点配置页 |
| 5 | 工作台 | `#screen-workbench` | E-01 ~ E-03、I-01 | 问候语、4 KPI、监控图、个人信息、快捷入口、待办、登录/在线、系统信息、AI 诊断、AI 助手对话、布局编辑 |
| 6 | 通知 | `#screen-notify` | F-01 ~ F-04 | 铃铛浮层、消息中心、分类与筛选、偏好、SSE 实时流、设备注册/注销 |
| 7 | 个人中心与安全 | `#screen-account` | G-01 ~ G-03 | 资料、安全等级、联系方式换绑、第三方绑定、改密、MFA、关闭账号 |
| 8 | 系统管理 | `#screen-admin` | H-01 ~ H-07 | 角色权限树（6 位矩阵）、用户角色分配、设置中心、文件管理、系统工具、特殊页降级 |
| 9 | 状态页与安全 | `#screen-status` | B-08、B-09、J-02 ~ J-05 | 403/404/429/500/加载/空态、401 回跳链路、权限按钮、XSS 与上传限制、响应式与令牌 |

### 4.1 登录与账号（保留强项）

- 能力开关全部来自 `GET /Auth/LoginConfig`；未启用的页签不渲染。
- 密码走 Challenge-Response 加密；错误、限流（429）、图形验证码失败都在卡片内提示，不跳页。
- MFA 用 `code=-7` / `mfa_required` 分支进入；SSO 回跳已绑定直接登录、未绑定进入 OAuth 注册。
- 验收点：密码/短信/邮箱、验证码刷新、租户编码、OAuth 三家、SSO 入口、注册成功激活提示、找回两步、激活双通道、MFA 备用码、退出清理。

### 4.2 壳层与导航（补齐 B-02）

- 侧栏 248 / 64 / 手机抽屉三态；折叠后图标 + 原生 tooltip。
- 菜单树按 `visible` 过滤；`newWindow` 追加外链图标；图标缺失回退 `fa-circle`；当前项高亮，面包屑来自 `findMenuChain`。
- 多标签：首页固定、活动标签高亮、关闭其它 / 关闭全部、`sessionStorage` 恢复。
- 命令面板：支持名称、拼音全拼、首字母；`~` 只看根菜单；`Ctrl+K`、↑↓、Enter、Esc。
- 主题 / 布局 / 语言即时切换；租户切换在用户菜单内，切换后整页刷新。
- 验收点：三态侧栏、面包屑、外链图标、隐藏菜单不出现、标签恢复、命令面板键盘操作、11 语词表、RTL 预览。

### 4.3 列表页（补齐 C-02 / C-03）

- 搜索控件按 `lovCode` / `dataSource` → 枚举 / Map → CLR 类型的顺序判定；角色是数据源多选，积分/余额才是数值区间。
- 地区三级级联（`/Cube/AreaParents` + `/Cube/AreaChilds`），部门 LOV 弹窗回填。
- 表格覆盖文本、布尔、枚举、数据源、数值、金额、百分比、日期、地区、图片、颜色、文件、超链接、虚拟列；行底色来自服务端 `GetClass`；状态用彩色文字；虚拟列标注 `view`。
- 列设置抽屉：显隐、顺序、固定列、恢复默认、`localStorage` 持久化。
- 统计行与列格式一致；批量条保留查询条件；删除选中 / 删除全部（输入“删除”）二次确认。
- 图表视图与表格共用查询；导入支持 Excel/Csv/Json/Zip，逐行返回失败原因；导出五格式。
- 验收点：8 个搜索字段、17 列表格横滚、3 种行底色、虚拟列、列设置、图表切换、导入结果、删除全部确认。

### 4.4 表单与详情

- 分组：基本信息 / 联系方式 / 数值与时长 / 内容与附件；宽字段自动占满整行。
- `fieldErrors` 同时给汇总与字段级提示；只读 Id、密码留空不修改、必填标记、字段说明。
- 完整 ItemType：LOV、地区、TimeSpan、颜色、图标、图片、文件、Markdown、Json；附件上传/预览/下载。
- 未保存确认、保存成功/失败/冲突三种反馈；站点设置作为单对象配置页。
- 验收点：必填、fieldErrors、只读、未保存确认、附件、Markdown 消毒、Json 校验、配置保存。

### 4.5 工作台

- 4 KPI、12 栅格卡片、监控曲线、个人信息、快捷入口、待办、登录/在线、系统信息。
- 布局编辑：拖动排序、隐藏、恢复隐藏、保存、重置；隐藏卡片保留在列表。
- AI 诊断：`POST /Admin/Index/AiDiagnose` SSE，展示步骤与建议；AI 助手面板演示工具调用与回答。
- 验收点：卡片拖动/隐藏/保存、监控 12 点、系统信息、诊断流、AI 上下文仅页面标识。

### 4.6 通知（从 0 到 1）

- 铃铛：未读数、最近 5 条、查看全部；浮层不阻塞页面。
- 消息中心：分类、已读状态、时间、关键字筛选；标记已读、处理、删除、全部已读。
- 偏好：站内 / 邮件 / 短信 / 移动推送，按分类订阅；关闭渠道仍保留站内消息。
- SSE：一次性 ticket、3s→6s→12s 重连、60s 轮询兜底；断线提示与心跳日志。
- 设备：注册、测试推送、注销；未激活设备单独标识。
- 验收点：未读数变化、筛选、已读、偏好保存、断线重连、设备注销。

### 4.7 个人中心与安全

- 资料：头像、显示名、性别、邮箱/手机、生日、备注；在线与登录信息。
- 安全：安全等级、改密强度、邮箱/手机换绑验证码、第三方绑定/解绑、MFA 扫码与备用码、关闭账号二次确认。
- 验收点：资料保存、换绑验证、解绑提示、密码规则、MFA 启停、关闭账号输入确认。

### 4.8 系统管理（H 缺口）

- H-02 角色权限树：左侧菜单树，右侧 6 个权限位矩阵（0x01/0x02/0x04/0x08/0x10/0x20），保存后缓存失效。
- H-03 用户角色分配：主角色 + 角色组，`PUT /Admin/User/{id}`。
- H-04 设置中心：站点/登录/安全/邮件/文件 Tabs + 4 个列表型配置入口。
- H-05 文件管理：路径面包屑、上传、压缩/解压/复制/移动/删除，二次确认。
- H-06 系统工具：数据库、模型、值集、定时作业、工作台部件、通知发送。
- H-07 降级：无 `/meta` 或接口型控制器显示说明页，可返回工作台。
- 验收点：权限矩阵保存、角色分配、设置保存、文件操作、工具页入口、降级不白屏。

### 4.9 状态页与安全

- 403 / 404 / 429 / 500 / 加载中 / 空数据六种状态，每种都有下一步动作与 traceId。
- 401：清 TokenManager → 记录 path + search → `/login?redirect=…`；403 不跳登录，429 保留输入。
- 权限按钮：可见 / 禁用（给出原因）/ 隐藏；危险操作二次确认。
- XSS 与上传：白名单、大小、双后缀、Markdown/HTML/Mermaid 消毒、安全文件名。
- 响应式与令牌：≥1280 / 992–1280 / ≤992 / ≤640；焦点环、aria、对比度、RTL。
- 验收点：六态、401 链路、权限三态、上传拒绝提示、断点表现。

## 5. 落地映射

### 5.1 现有文件（直接改造）

| 设计区域 | 文件 | 改造点 |
|----------|------|--------|
| 全局壳层 / 菜单 / 标签 / 用户 / 租户 | `web/src/routes/+layout.svelte` | B-02 面包屑、`icon`/`newWindow`/`visible`；用户菜单与租户切换样式；侧栏抽屉；主题/语言入口 |
| 工作台 | `web/src/routes/+page.svelte` | E-01/E-02 视觉对齐；E-03 诊断入口与 SSE 展示 |
| 实体列表 / 表单 / 配置 | `web/src/routes/[...type]/+page.svelte` | C-02 多选/数值区间/地区/LOV；C-03 行底色/彩色文字/虚拟列；C-04 抽屉化；C-08 删除全部；D-03/D-05 完整控件 |
| 登录 / 注册 / 找回 / 激活 | `web/src/routes/login/+page.svelte`、`register/+page.svelte`、`forgot-password/+page.svelte`、`activate/+page.svelte` | 词表化；SSO/OAuth 视觉对齐；错误与限流反馈 |
| 个人中心 / 安全 | `web/src/routes/account/profile/+page.svelte`、`account/security/+page.svelte` | G-02 换绑与解绑；G-03 MFA 与关闭账号文案/布局 |
| 字段控件 | `web/src/lib/components/FieldInput.svelte` | D-03 颜色/图标/Markdown/Json/附件 |
| 列设置 | `web/src/lib/components/ColumnSetting.svelte` | C-04 抽屉、固定列、搜索列名 |
| 菜单搜索 | `web/src/lib/components/MenuSearch.svelte` | B-06 键盘提示与路径展示 |
| 语言切换 | `web/src/lib/components/LanguageSwitch.svelte` | J-01 即时切换（当前整页刷新可保留，文案说明） |
| AI 助手 | `web/src/lib/components/AiAssistant.svelte` | I-01 视觉对齐；上下文与工具卡片 |
| API / 令牌 | `web/src/lib/api.ts` | J-03 401/403/429 分流；`Accept-Language` / `X-Tenant` |
| 搜索 / 格式化 / 表单 / 偏好 | `web/src/lib/utils/search.ts`、`format.ts`、`form.ts`、`prefs.ts` | C-02 搜索值构建；C-03 格式化；D-04 校验；列设置持久化 |
| 主题与站点 | `web/src/lib/stores/app.ts`、`web/src/app.css` | 令牌补齐（`--primary-weak`、语义色、阴影、焦点环）；暗色覆盖 |
| 用户与菜单 | `web/src/lib/stores/user.ts` | 租户切换、菜单权限、用户信息 |
| 单测 | `web/src/__tests__/*` | 新增搜索控件、权限、通知状态机的用例 |
| E2E | `E2ETest/` | 九屏关键路径（列表搜索、列设置、导入、通知、权限树、语言切换） |

### 5.2 需新增的文件（按屏）

| 屏 | 新增文件（建议） | 说明 |
|----|------------------|------|
| 通知 | `web/src/lib/components/NotifyBell.svelte`、`web/src/routes/notify/+page.svelte`、`web/src/lib/stores/notify.ts`、`web/src/lib/utils/notify.ts` | F-01 ~ F-04；共享包未封装，按 `/Notify/*` 调用 |
| 系统管理 | `web/src/routes/admin/role/+page.svelte`、`admin/settings/+page.svelte`、`admin/files/+page.svelte`、`admin/tools/+page.svelte` | H-02 ~ H-06；H-01 复用 `[...type]`；H-07 兜底组件 |
| 状态页 | `web/src/routes/+error.svelte`、`web/src/lib/components/StatePage.svelte` | 403/404/429/500 统一组件；401 仍由 `api.ts` 处理 |
| 多语言 | `web/src/lib/i18n/*.ts`（或复用 `@newlifex/cube/i18n`） | 抽出静态中文；更新 `html lang/dir` |
| 主题 | `web/src/lib/utils/theme.ts` | `data-theme` / `.dark` 映射、跟随系统、持久化 |

### 5.3 端点清单（设计稿只引用这些）

| 域 | 端点 |
|----|------|
| 认证 | `GET /Auth/LoginConfig`、`GET /Auth/Captcha`、`GET /Auth/Challenge`、`POST /Auth/Login`、`POST /Auth/Register`、`POST /Auth/SendCode`、`POST /Auth/Activate`、`POST /Auth/SendActivateCode`、`POST /Auth/ResetPassword`、`GET /Auth/Info`、`POST /Auth/Logout`、`GET /Auth/OAuthPendingInfo`、`POST /Auth/SwitchTenant`、`POST /Auth/VerifyContact`、`POST /Auth/CloseAccount` |
| MFA | `POST /Mfa/Verify`、`GET /Mfa/Status`、`POST /Mfa/Setup`、`POST /Mfa/Activate`、`POST /Mfa/Disable` |
| 公共 | `GET /Cube/MenuTree`、`GET /Cube/Site`、`GET /Cube/GetPageConfig?kind=page&page=…`、`GET /Cube/Lookup`、`GET /Cube/AreaParents`、`GET /Cube/AreaChilds`、`GET/POST /Cube/Setting` |
| 实体 | `GET {type}`、`GET {type}/{id}`、`POST {type}`、`PUT {type}/{id}`、`DELETE {type}/{id}`、`DELETE {type}?ids=`、`DELETE {type}?<搜索条件>`、`GET {type}/export?format=`、`POST {type}/import`、`GET {type}/charts`、`POST {type}/attachments` |
| 工作台 | `GET /Admin/Index/Dashboard`、`GET /Admin/Index/MonitorData`、`GET /Admin/Index/GetWidgetLayout`、`POST /Admin/Index/SaveWidgetLayout`、`POST /Admin/Index/ResetWidgetLayout`、`POST /Admin/Index/AiDiagnose`（SSE） |
| 通知 | `/Notify/Count`、`/Notify/Recent`、`/Notify/StreamTicket`、`/Notify/Stream`、`/Notify/RegisterDevice`、`/Notify/UnregisterDevice` |
| 系统管理 | `GET /Admin/Role/PermissionTree`、`POST /Admin/Role/SavePermission`、`PUT /Admin/User/{id}`（roleId / roleIds）、`/Admin/File/*` |
| AI | `POST /Ai/AiChat`（SSE）、`POST /Ai/OperationResult` |

> 说明：Svelte 皮肤 `createCubeApi({ baseURL: '' })`，上表路径即实际相对路径；`{type}` 形如 `/Admin/User`。

## 6. 迁移与风险

| 风险 | 影响 | 处理 |
|------|------|------|
| 版本差（5.55 / 2.70 / 4.1 → 5.60 / 3.x / 4.3） | SvelteKit 3 可能调整 `$app/state`、adapter、路由类型；Tailwind 4.3 可能调整主题语法 | 单独立项升级；先跑 `pnpm check` + `pnpm test:unit` + `pnpm build`；不与功能补齐混提交 |
| Svelte 5 Runes | 新组件易写成旧 `$:` / store 混用 | 组件内用 `$state/$derived/$effect/$props`；跨页共享才进 `lib/stores`；避免在 `$effect` 写回自身依赖 |
| `{@html}` 与 Markdown/Mermaid | XSS | 渲染前统一消毒；AI 消息与富文本同样处理；不使用未净化的 `{@html}` |
| 静态中文 / 词表 | J-01 不达标 | 先抽界面文案，再让菜单/字段/枚举走 `/meta` + `Accept-Language`；`html lang/dir` 随语言更新；RTL 用逻辑属性 |
| 暗色主题 | 现有 `app.css` 用 `.dark` 类；设计稿用 `data-theme` | 在 `app.html`/layout 做一次映射：`data-theme=dark` ↔ `.dark`；图表颜色读 CSS 变量 |
| 后端元数据缺口 | 行底色、虚拟列、按钮权限位若 `/meta` 不下发就无法实现 | 先确认 `ListField.GetClass`、`view` 渲染器、`meta.toolbar.includes` 的下发；缺失时降级为普通列/无底色并记录 |
| 通知 / 系统特殊页无共享包封装 | 工作量大、易各写一套 | 统一 `lib/utils/notify.ts` 与请求层；SSE 封装 ticket + 重连；F/H 各自补测试 |
| SSE 与浏览器节流 | 后台标签页心跳延迟、断线 | 服务端心跳 + 前端指数退避 + 60s 轮询兜底；页面隐藏时暂停重连 |
| 设计稿 CDN / 固定工具栏 | 不能直接上线 | CDN 仅设计稿；生产用 `@tailwindcss/vite` 与本地图标；工具条、`#screen-*`、宽度示意全部移除 |
| 2560 超宽 | 表格/图表拉得过长 | 内容最大 1780px 居中；KPI 字号在 ≥2000 加一档；表格保持横向滚动 |
| ECharts 5.6 vs 6.1 | 配置项差异 | 设计稿只用通用 option；升级 ECharts 时跑图表页冒烟 |

### 6.1 设计取舍（自主决策记录）

1. **工具条短标签**：1440 宽度下 9 个全称 + 主题 + 宽度放不下，按钮改为“登录账号 / 壳层导航 / …”并加 `title` 提示；不影响屏幕识别。
2. **RTL 隔离**：切换 `ar-SA` 时真实更新 `html lang/dir`，但设计稿画布保持 LTR 以便逐屏评审，RTL 只在“多语言与 RTL”预览卡内演示。生产实现应对整个应用生效。
3. **列设置侧栏化**：设计稿把抽屉画成表格右侧的 292px 侧栏，避免遮住表格；生产可保持 overlay 抽屉，交互不变。
4. **通知铃铛浮层**：在通知屏单独给足 404px 预览高度，保证 3 条消息与“查看全部”完整可见。
5. **头像内联 SVG**：主头像使用无渐变 id 冲突的简化剪影；小头像使用内联 SVG 或纯色字母，避免外部图片依赖。
6. **不接真实接口**：设计稿全部静态数据；所有按钮不发起请求，避免误触生产环境。

## 7. 验收清单

### 7.1 设计稿结构

- [x] 单文件、`lang="zh-CN"`、`meta description`、标题“Svelte 皮肤设计稿 - 魔方”
- [x] 9 个 `<section class="screen">`，9 个屏幕 `id`，9 个 `.spec-bar`，`id` 无重复
- [x] 顶部固定工具条：9 屏 + 明暗 + 1440/2560/390；切屏同步 `#screen-*`，刷新恢复
- [x] `:root` 令牌逐项注释；`[data-theme="dark"]` 覆盖
- [x] 无占位文本 / 无待办标记；真实中文数据；头像内联 SVG
- [x] `<!-- [编号] … -->` 标注实现映射与现有端点；危险操作二次确认；`aria-label` / `focus-visible`

### 7.2 浏览器抽检（Playwright）

| 项 | 结果 |
|----|------|
| 1440 × 900 页面横向溢出 | 无（`scrollWidth 1430 < 1440`） |
| 2560 × 1400 页面横向溢出 | 无（内容最大 1780px 居中） |
| 390 × 844 页面横向溢出 | 无（`scrollWidth 380 < 390`；表格在自身容器内横滚） |
| 控制台错误 | 0（已补 data URI favicon） |
| 暗色切换 | 通过；图表重建、组件颜色跟随令牌 |
| 语言切换 | 通过；`html lang/dir` 更新，RTL 预览翻转，画布保持 LTR 便于评审 |
| 侧栏折叠 / 手机抽屉 | 通过；≤992 抽屉 + 遮罩，宽屏 248 ↔ 64 |
| 列设置抽屉 | 通过；开关后表格占满宽度 |
| 相对链接 | `Svelte-设计说明.md` 存在且可打开 |

### 7.3 实现验收（后续）

- [ ] `pnpm check`、`pnpm test:unit`、`pnpm build` 通过
- [ ] 九屏逐屏对照设计稿；每屏至少一张 1440 截图 + 390 截图
- [ ] C-02 八类搜索控件全部可提交正确参数
- [ ] C-03 全部 ItemType、行底色、彩色文字、虚拟列有数据
- [ ] B-02 面包屑、图标、`newWindow`、`visible` 生效
- [ ] J-01 至少中/英/阿三语即时切换，`html lang/dir` 正确
- [ ] F-01 ~ F-04 与 H-02 ~ H-07 至少各一条 E2E
- [ ] 401/403/429/500 与上传限制有手工冒烟记录

## 8. 变更记录

| 日期 | 变更 |
|------|------|
| 2026-12-04 | 首版：九屏设计稿与设计说明；覆盖 A-01…J-05，重点补齐 C-02/C-03、B-02、J-01、F 通知域与 H 系统特殊页 |
