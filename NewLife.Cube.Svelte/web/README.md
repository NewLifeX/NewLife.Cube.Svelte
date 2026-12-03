# NewLife.Cube.Svelte 前端

SvelteKit 2 + Svelte 5 + Tailwind CSS 4 管理后台前端，编译产物输出到 `../wwwroot` 并嵌入 DLL。

## 功能

- 认证：密码/验证码登录、图片验证码、MFA、多租户、OAuth、注册、找回密码、账号激活、登录回跳。
- 列表：元数据驱动字段、高级搜索、排序分页、列设置持久化、树形表格、图表切换、导入导出、开发操作、自定义工具栏、配置页。
- 布局：递归菜单、Ctrl+K 菜单搜索、多标签页持久化、深浅主题、界面语言、租户切换、账号中心。
- AI 助手：`/Ai/AiChat` SSE 流式对话、工具调用展示、Markdown/Mermaid、`run_js` 回传、表单智能填充。

## 开发

```bash
pnpm install
pnpm dev      # http://localhost:5186
pnpm build    # 输出到 ../wwwroot
pnpm test:unit
pnpm check    # svelte-kit sync + svelte-check
```
