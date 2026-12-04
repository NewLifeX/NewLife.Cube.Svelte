<!--
  魔方 AI 助手（Svelte 皮肤）悬浮窗

  协议与 Cube.Vue `AiAssistant.vue` / MVC `ai-assistant.js` 一致：
  POST /Ai/AiChat（body 携带 area/controller 目标页面）→ SSE {type: content_delta|tool_call_start|tool_call_done|tool_call_error|run_js|error}
  run_js 结果回传 POST /Ai/OperationResult；fill_form 结果交给当前打开的表单。
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import { siteConfig } from '#lib/stores/app.ts';
  import { toast } from '#lib/stores/toast.ts';
  import { getApi } from '#lib/api.ts';
  import { aiPageContext } from '#lib/utils/aiContext.ts';
  import {
    encodeAiQuery,
    loadAiSessionId,
    parseAiTarget,
    parseSseChunk,
    resetAiSessionId,
    serializeAiResult,
    type AiSseEvent,
  } from '#lib/utils/aiChat.ts';
  import { applyAiFillValues } from '#lib/utils/aiFormBridge.ts';
  import { escapeHtml, renderAiMarkdown } from '#lib/utils/aiMarkdown.ts';
  import { renderMermaidBlocks } from '#lib/utils/mermaidRenderer.ts';
  import { languageHeaders } from '#lib/utils/language.ts';
  import { tenantHeaders } from '#lib/utils/tenant.ts';
  import { t } from '#lib/utils/i18n.ts';

  interface Msg {
    id: number;
    type: 'user' | 'assistant';
    text?: string;
    html: string;
  }

  interface ToolCard {
    id: string;
    name: string;
    status: 'start' | 'done' | 'error';
  }

  const ai = $derived($siteConfig?.features?.ai);
  const enabled = $derived(!!ai?.enabled);
  const primaryColor = $derived(ai?.primaryColor || '#2ecc71');
  const secondaryColor = $derived(ai?.secondaryColor || '#1e8e3e');
  const mermaidUrl = $derived(ai?.mermaidUrl || '');

  let visible = $state(false);
  let input = $state('');
  let streaming = $state(false);
  let think = $state(false);
  let messages = $state<Msg[]>([]);
  let toolCards = $state<ToolCard[]>([]);
  let msgBox: HTMLDivElement | null = $state(null);
  let maximized = $state(false);
  let pageKey = $state(page.url.pathname || '/');
  let sessionId = $state('');

  let seq = 0;

  const quickActions = $derived.by(() => {
    const ctx = $aiPageContext;
    if (ctx.page === 'form') {
      return [
        { label: $t('📝 帮我填表'), prompt: $t('帮我填写当前表单') },
        ...(ctx.mode === 'edit' ? [{ label: $t('🔍 分析当前记录'), prompt: $t('分析当前记录') }] : []),
        { label: $t('🩺 系统诊断'), prompt: $t('检查系统运行状态') },
      ];
    }
    if (ctx.page === 'detail') {
      return [
        { label: $t('🔍 分析当前记录'), prompt: $t('分析当前记录') },
        { label: $t('🩺 系统诊断'), prompt: $t('检查系统运行状态') },
      ];
    }
    return [
      { label: $t('📊 分析当前数据'), prompt: $t('分析当前列表数据') },
      { label: $t('🩺 系统诊断'), prompt: $t('检查系统运行状态') },
    ];
  });

  onMount(() => {
    try {
      maximized = localStorage.getItem('cube-ai-maximized') === '1';
    } catch {
      maximized = false;
    }
    sessionId = loadAiSessionId(pageKey);
  });

  // SPA 路由切换时按新页面路径切换会话
  $effect(() => {
    const path = page.url.pathname || '/';
    if (path !== pageKey) {
      pageKey = path;
      sessionId = loadAiSessionId(path);
    }
  });

  /** 统一请求头：令牌 + 语言 + 租户 */
  function aiHeaders(json = false): Record<string, string> {
    const headers: Record<string, string> = { ...languageHeaders(), ...tenantHeaders() };
    const token = getApi().tokenManager.getToken();
    if (token) headers.Authorization = `bearer ${token}`;
    if (json) headers['Content-Type'] = 'application/json';
    return headers;
  }

  async function scrollBottom() {
    await tick();
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
  }

  function toggleMaximize() {
    maximized = !maximized;
    try {
      localStorage.setItem('cube-ai-maximized', maximized ? '1' : '0');
    } catch {
      /* ignore */
    }
    void scrollBottom();
  }

  function appendUser(text: string) {
    messages = [...messages, { id: ++seq, type: 'user', text, html: '' }];
    void scrollBottom();
  }

  function appendAssistant() {
    messages = [...messages, { id: ++seq, type: 'assistant', html: '' }];
    // 必须返回状态数组中的响应式代理：直接返回原始对象，后续流式赋值不会触发布局更新
    const msg = messages[messages.length - 1];
    void scrollBottom();
    return msg;
  }

  /** 处理工具事件（tool_call_start / tool_call_done / tool_call_error） */
  function handleTool(status: 'start' | 'done' | 'error', json: AiSseEvent) {
    const id = String(json.toolCallId || '');
    const name = String(json.name || $t('工具'));
    const cards = [...toolCards];
    let card = cards.find((item) => item.id === id);
    if (!card) {
      card = { id, name, status: 'start' };
      cards.push(card);
    }
    if (status === 'start') {
      card.name = name || card.name;
      card.status = 'start';
    } else if (status === 'done') {
      card.status = 'done';
      // fill_form 完成 → 交给当前打开的表单
      if (name === 'fill_form' && json.result) {
        try {
          const data = JSON.parse(String(json.result)) as { kind?: string; values?: Record<string, unknown> };
          if (data?.kind === 'fill_form' && data.values) {
            if (applyAiFillValues(data.values)) {
              const names = Object.keys(data.values).join(', ');
              toast.success($t('AI 已预填 {0} 个字段：{1}', Object.keys(data.values).length, names));
            }
          }
        } catch {
          /* 解析失败忽略 */
        }
      }
    } else {
      card.status = 'error';
    }
    toolCards = cards;
    void scrollBottom();
  }

  /** 回传浏览器操作结果到全局 AI 控制器，完成等待中的工具调用 */
  async function postOperationResult(checkpointId: string, result: string) {
    try {
      await fetch('/Ai/OperationResult', {
        method: 'POST',
        headers: aiHeaders(true),
        body: JSON.stringify({ checkpointId, result }),
      });
    } catch {
      // 回传失败忽略，后端会超时自动失败
    }
  }

  /** 处理后端下发的 run_js 事件：执行脚本并回传结果 */
  function handleRunJs(json: AiSseEvent) {
    const checkpointId = String(json.checkpointId || '');
    const script = String(json.script || '');
    let result: string;
    try {
      const fn = new Function(script);
      result = JSON.stringify({ ok: true, value: serializeAiResult(fn()) });
    } catch (e) {
      result = JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) });
    }
    // 结果过大时截断，避免请求体膨胀
    if (result.length > 8192) result = result.substring(0, 8192);
    void postOperationResult(checkpointId, result);
  }

  /** 发送消息 */
  async function send() {
    if (streaming) return;
    const text = input.trim();
    if (!text) return;
    input = '';
    streaming = true;

    appendUser(text);
    const assistant = appendAssistant();
    let full = '';

    const ctx = $aiPageContext;
    const target = parseAiTarget(page.url.pathname);
    try {
      const resp = await fetch('/Ai/AiChat', {
        method: 'POST',
        headers: aiHeaders(true),
        body: JSON.stringify({
          sessionId,
          message: text,
          page: ctx.page,
          mode: ctx.mode,
          id: ctx.id || 0,
          query: encodeAiQuery(ctx.query),
          area: target.area,
          controller: target.controller,
          url: page.url.pathname,
          think,
        }),
      });

      if (!resp.ok) {
        let message = `HTTP ${resp.status}`;
        try {
          const body = await resp.text();
          const data = body ? (JSON.parse(body) as { message?: string }) : null;
          if (data?.message) message = data.message;
        } catch {
          /* 非 JSON 响应体 */
        }
        throw new Error(message);
      }

      // 区分 SSE 与 JSON 错误：后端失败时返回 application/json
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('text/event-stream')) {
        const body = await resp.text();
        let message = $t('AI 请求失败');
        try {
          const data = body ? (JSON.parse(body) as { message?: string }) : null;
          if (data?.message) message = data.message;
        } catch {
          /* 非 JSON 响应体 */
        }
        throw new Error(message);
      }

      const reader = resp.body?.getReader();
      if (!reader) throw new Error($t('AI 响应流不可用'));

      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const parsed = parseSseChunk(buffer, decoder.decode(value, { stream: true }));
        buffer = parsed.buffer;
        for (const json of parsed.events) {
          if (json.type === 'content_delta') {
            full += String(json.content || '');
            assistant.html = renderAiMarkdown(full);
            // 触发 Svelte 更新（数组项是普通对象，需整体替换）
            messages = [...messages];
            void scrollBottom();
          } else if (json.type === 'tool_call_start') {
            handleTool('start', json);
          } else if (json.type === 'tool_call_done') {
            handleTool('done', json);
          } else if (json.type === 'tool_call_error') {
            handleTool('error', json);
          } else if (json.type === 'run_js') {
            handleRunJs(json);
          } else if (json.type === 'error') {
            assistant.html = `<span style="color:#c62828">⚠️ ${escapeHtml(String(json.message || $t('AI 调用失败')))}</span>`;
            messages = [...messages];
            void scrollBottom();
          }
          // message_start / message_done / thinking_delta / heartbeat 无需处理
        }
      }
    } catch (err) {
      assistant.html = `<span style="color:#c62828">⚠️ ${escapeHtml(
        err instanceof Error ? err.message : $t('请求失败'),
      )}</span><br><small>${$t('请确认 AI 服务已启用（系统设置中开启 AISwitch）')}</small>`;
      messages = [...messages];
      void scrollBottom();
    } finally {
      // 标记遗留“正在调用”的工具卡片为中断
      toolCards = toolCards.map((card) =>
        card.status === 'start' ? { ...card, status: 'error', name: card.name + $t('（中断）') } : card,
      );
      streaming = false;
      // 流结束后再渲染 Mermaid，避免流式期间逐字重渲染
      await tick();
      renderMermaidBlocks(msgBox, mermaidUrl);
    }
  }

  function quick(prompt: string) {
    input = prompt;
    void send();
  }

  /** 清空当前页面会话，不影响其他页面 */
  function clear() {
    messages = [];
    toolCards = [];
    sessionId = resetAiSessionId(pageKey);
  }
</script>

{#if enabled}
  <div class="ai-assistant" class:panel-open={visible} style="--ai-primary: {primaryColor}; --ai-secondary: {secondaryColor};" data-testid="ai-assistant">
    <!-- 悬浮球 -->
    <button type="button" class="ai-fab" title={$t('AI 助手')} aria-label={$t('AI 助手')} onclick={() => (visible = !visible)} data-testid="ai-fab">
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <g fill="#2ecc71">
          <circle cx="12" cy="7" r="4.6" />
          <circle cx="17" cy="12" r="4.6" />
          <circle cx="12" cy="17" r="4.6" />
          <circle cx="7" cy="12" r="4.6" />
        </g>
        <circle cx="12" cy="12" r="2.6" fill="#ffffff" />
      </svg>
    </button>

    <!-- 对话面板 -->
    {#if visible}
      <div class="ai-panel" class:maximized={maximized} data-testid="ai-panel">
        <div class="ai-panel-header">
          <span class="ai-title">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <g fill="#ffffff">
                <circle cx="12" cy="7" r="4.6" />
                <circle cx="17" cy="12" r="4.6" />
                <circle cx="12" cy="17" r="4.6" />
                <circle cx="7" cy="12" r="4.6" />
              </g>
              <circle cx="12" cy="12" r="2.6" fill="rgba(0, 0, 0, 0.25)" />
            </svg>
            {$t('AI 助手')}
          </span>
          <div class="ai-actions">
            <button type="button" class="ai-header-btn" title={maximized ? $t('还原') : $t('最大化')} onclick={toggleMaximize}>{maximized ? '⤡' : '⤢'}</button>
            <button type="button" class="ai-header-btn" title={$t('清空会话')} onclick={clear}>🗑</button>
            <button type="button" class="ai-header-btn" title={$t('收起')} onclick={() => (visible = false)}>✕</button>
          </div>
        </div>

        <div bind:this={msgBox} class="ai-messages">
          {#if messages.length === 0}
            <div class="ai-welcome">
              <p>{$t('我是魔方 AI 助手 👋 可以分析当前数据、填写表单、检查系统状态。试试下面的快捷指令，或直接提问。')}</p>
              <div class="ai-quick">
                {#each quickActions as item}
                  <button type="button" class="ai-quick-btn" onclick={() => quick(item.prompt)}>{item.label}</button>
                {/each}
              </div>
            </div>
          {/if}

          {#each messages as m (m.id)}
            {#if m.type === 'user'}
              <div class="ai-msg ai-user"><div class="ai-bubble">{m.text}</div></div>
            {:else}
              <div class="ai-msg ai-assistant-msg"><div class="ai-bubble">{@html m.html}</div></div>
            {/if}
          {/each}

          {#each toolCards as card (card.id)}
            <div class="ai-tool" class:ai-tool-done={card.status === 'done'} class:ai-tool-error={card.status === 'error'}>
              {#if card.status === 'start'}
                {$t('🔧 正在调用')} <b>{card.name}</b>...
              {:else if card.status === 'done'}
                ✅ <b>{card.name}</b> {$t('完成')}
              {:else}
                ❌ <b>{card.name}</b> {$t('失败')}
              {/if}
            </div>
          {/each}
        </div>

        <div class="ai-panel-footer">
          <label class="ai-think" title={$t('深度推理更准确，但耗时更长')}>
            <input type="checkbox" bind:checked={think} /> {$t('深度')}
          </label>
          <textarea
            class="ai-input"
            rows="1"
            bind:value={input}
            placeholder={streaming ? $t('AI 正在回复...') : $t('输入问题，Enter 发送')}
            disabled={streaming}
            onkeydown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            data-testid="ai-input"
          ></textarea>
          <button type="button" class="ai-send" title={$t('发送')} disabled={streaming} onclick={send} data-testid="ai-send">
            {streaming ? '…' : '➤'}
          </button>
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  .ai-assistant {
    position: fixed;
    right: 24px;
    bottom: 24px;
    z-index: 3000;
  }
  .ai-assistant.panel-open .ai-fab {
    display: none;
  }
  .ai-fab {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--ai-primary) 0%, var(--ai-secondary) 100%);
    box-shadow: 0 4px 14px color-mix(in srgb, var(--ai-primary) 50%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: transform 0.2s;
    border: 0;
  }
  .ai-fab:hover {
    transform: scale(1.08);
  }
  .ai-panel {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 460px;
    height: 70vh;
    min-height: 400px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: 0 8px 30px rgba(0, 0, 0, 0.18);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .ai-panel.maximized {
    position: fixed;
    left: 20px;
    top: 20px;
    right: 20px;
    bottom: 20px;
    width: auto;
    height: auto;
  }
  .ai-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    background: linear-gradient(135deg, var(--ai-primary) 0%, var(--ai-secondary) 100%);
    color: #fff;
    font-weight: 600;
  }
  .ai-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .ai-actions {
    display: flex;
    gap: 2px;
  }
  .ai-header-btn {
    border: 0;
    background: transparent;
    color: #fff;
    cursor: pointer;
    padding: 2px 6px;
    border-radius: 4px;
  }
  .ai-header-btn:hover {
    background: rgba(255, 255, 255, 0.2);
  }
  .ai-messages {
    flex: 1;
    overflow-y: auto;
    padding: 14px;
  }
  .ai-welcome {
    color: var(--text-secondary);
    font-size: 13px;
  }
  .ai-welcome p {
    margin: 0 0 10px;
  }
  .ai-quick {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .ai-quick-btn {
    border: 1px solid var(--border);
    background: var(--bg-secondary);
    color: var(--text);
    border-radius: 999px;
    padding: 3px 10px;
    font-size: 12px;
    cursor: pointer;
  }
  .ai-msg {
    display: flex;
    margin-bottom: 10px;
  }
  .ai-user {
    justify-content: flex-end;
  }
  .ai-bubble {
    max-width: 88%;
    border-radius: 10px;
    padding: 8px 11px;
    font-size: 13px;
    line-height: 1.55;
    word-break: break-word;
    background: var(--bg-secondary);
  }
  .ai-user .ai-bubble {
    background: var(--ai-primary);
    color: #fff;
  }
  .ai-tool {
    font-size: 12px;
    color: var(--text-secondary);
    border: 1px dashed var(--border);
    border-radius: 6px;
    padding: 4px 8px;
    margin-bottom: 6px;
  }
  .ai-tool-done {
    color: #15803d;
    border-color: #86efac;
  }
  .ai-tool-error {
    color: #b91c1c;
    border-color: #fca5a5;
  }
  .ai-panel-footer {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    border-top: 1px solid var(--border);
    padding: 8px 10px;
  }
  .ai-think {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 12px;
    color: var(--text-secondary);
    white-space: nowrap;
  }
  .ai-input {
    flex: 1;
    resize: none;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 7px 9px;
    font-size: 13px;
    background: var(--bg);
    color: var(--text);
    outline: none;
    max-height: 96px;
  }
  .ai-send {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: 0;
    color: #fff;
    background: var(--ai-primary);
    cursor: pointer;
    flex: 0 0 auto;
  }
  .ai-send:disabled {
    opacity: 0.6;
  }
  /* AI 回复 Markdown 排版 */
  :global(.ai-bubble p) {
    margin: 0 0 6px;
  }
  :global(.ai-bubble p:last-child) {
    margin-bottom: 0;
  }
  :global(.ai-bubble ul),
  :global(.ai-bubble ol) {
    margin: 0 0 6px;
    padding-left: 18px;
    list-style: revert;
  }
  :global(.ai-bubble h1),
  :global(.ai-bubble h2),
  :global(.ai-bubble h3) {
    font-weight: 600;
    margin: 8px 0 4px;
    font-size: 14px;
  }
  :global(.ai-bubble table) {
    border-collapse: collapse;
    margin: 6px 0;
    font-size: 12px;
    display: block;
    overflow-x: auto;
  }
  :global(.ai-bubble th),
  :global(.ai-bubble td) {
    border: 1px solid var(--border);
    padding: 3px 6px;
  }
  :global(.ai-bubble pre) {
    position: relative;
    background: #0f172a;
    color: #e2e8f0;
    border-radius: 6px;
    padding: 10px;
    overflow-x: auto;
    font-size: 12px;
    margin: 6px 0;
  }
  :global(.ai-bubble code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  :global(.ai-bubble .ai-code-lang) {
    display: block;
    font-size: 10px;
    color: #94a3b8;
    margin-bottom: 4px;
    text-transform: uppercase;
  }
  :global(.ai-bubble a) {
    color: #2563eb;
    text-decoration: underline;
  }
  :global(.ai-bubble .ai-mermaid svg) {
    max-width: 100%;
    height: auto;
  }
</style>
