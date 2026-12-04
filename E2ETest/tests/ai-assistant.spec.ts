import { expect, test } from '@playwright/test';
import { login } from './helpers';

/** 构造 SSE 响应体 */
function sse(events: Record<string, unknown>[]) {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
}

test.describe('AI 助手', () => {
  test('悬浮球、流式对话、工具卡片与表单智能填充', async ({ page }) => {
    // 开启站点 AI 能力（演示库默认关闭，测试内仅覆盖响应）
    await page.route('**/Cube/Site*', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data = {
        ...json.data,
        features: {
          ...(json.data?.features ?? {}),
          ai: { enabled: true, primaryColor: '#2ecc71', secondaryColor: '#1e8e3e', mermaidUrl: '' },
          menuSearch: true,
        },
      };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
    });

    const operationBodies: Array<Record<string, unknown>> = [];
    await page.route('**/Ai/OperationResult', async (route) => {
      operationBodies.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 0 }) });
    });

    const fillResult = JSON.stringify({ kind: 'fill_form', values: { Name: 'AI张三', Age: 18 } });
    await page.route('**/Ai/AiChat', async (route) => {
      const body = sse([
        { type: 'message_start', messageId: 0 },
        { type: 'content_delta', content: '**正在分析表单**' },
        { type: 'tool_call_start', toolCallId: 'c1', name: 'get_form_schema' },
        { type: 'tool_call_done', toolCallId: 'c1', name: 'get_form_schema', result: '{"fields":[]}' },
        { type: 'tool_call_start', toolCallId: 'c2', name: 'fill_form' },
        { type: 'tool_call_done', toolCallId: 'c2', name: 'fill_form', result: fillResult },
        { type: 'run_js', checkpointId: 'cp1', script: 'return document.title;' },
        { type: 'content_delta', content: '\n\n已为你填写表单' },
        { type: 'message_done', messageId: 0 },
      ]);
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
        body,
      });
    });

    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();

    // 打开新增表单，AI 填表目标应接收字段值
    await page.getByTestId('add-button').click();
    const modal = page.getByTestId('form-modal');
    await expect(modal).toBeVisible();

    const fab = page.getByTestId('ai-fab');
    await expect(fab).toBeVisible();
    await fab.click();

    const panel = page.getByTestId('ai-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByText('我是魔方 AI 助手')).toBeVisible();
    await expect(panel.getByRole('button', { name: /帮我填表/ })).toBeVisible();
    await expect(fab).toBeHidden();

    await page.getByTestId('ai-input').fill('帮我填写当前表单');
    await page.getByTestId('ai-send').click();

    await expect(panel.getByText('帮我填写当前表单')).toBeVisible();
    await expect(panel.locator('.ai-bubble strong').filter({ hasText: '正在分析表单' })).toBeVisible();
    await expect(panel.getByText('已为你填写表单')).toBeVisible();
    await expect(panel.locator('.ai-tool')).toHaveCount(2);
    await expect(panel.locator('.ai-tool-done')).toHaveCount(2);
    await expect(panel.getByText('fill_form')).toBeVisible();

    // 表单被 AI 预填
    await expect(modal.getByPlaceholder('请输入名称')).toHaveValue('AI张三');
    await expect(modal.getByPlaceholder('请输入年龄')).toHaveValue('18');

    // run_js 结果回传
    await expect.poll(() => operationBodies.length).toBeGreaterThan(0);
    expect(operationBodies[0].checkpointId).toBe('cp1');
    expect(String(operationBodies[0].result)).toContain('用户');

    // 最大化状态持久化
    await panel.getByTitle('最大化').click();
    await expect(panel).toHaveClass(/maximized/);
    expect(await page.evaluate(() => localStorage.getItem('cube-ai-maximized'))).toBe('1');

    // 清空会话
    await panel.getByTitle('清空会话').click();
    await expect(panel.getByText('我是魔方 AI 助手')).toBeVisible();
    await expect(panel.getByText('帮我填写当前表单')).toHaveCount(0);

    // 收起面板后悬浮球恢复
    await panel.getByTitle('收起').click();
    await expect(panel).toHaveCount(0);
    await expect(fab).toBeVisible();
  });

  test('AI 关闭时不渲染悬浮球', async ({ page }) => {
    // 演示库默认开启 AI，这里只覆盖站点配置验证关闭态
    await page.route('**/Cube/Site*', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data = { ...(json.data ?? {}), features: { ...(json.data?.features ?? {}), ai: { enabled: false } } };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
    });
    await login(page);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('data-table')).toBeVisible();
    await expect(page.getByTestId('ai-fab')).toHaveCount(0);
  });
});
