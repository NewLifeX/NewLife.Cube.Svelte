import { describe, expect, it } from 'vitest';
import {
  aiSessionKey,
  encodeAiQuery,
  loadAiSessionId,
  parseAiTarget,
  parseSseChunk,
  resetAiSessionId,
  serializeAiResult,
} from '#lib/utils/aiChat.ts';

function createStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  } as unknown as Storage;
}

describe('AI 协议工具', () => {
  it('页面路径解析为区域与控制器', () => {
    expect(parseAiTarget('/School/Student')).toEqual({ area: 'School', controller: 'Student' });
    expect(parseAiTarget('/Test/TestField?x=1')).toEqual({ area: 'Test', controller: 'TestField' });
    expect(parseAiTarget('/')).toEqual({ area: '', controller: '' });
  });

  it('按页面隔离会话号，可重置', () => {
    const storage = createStorage();
    const sid1 = loadAiSessionId('/School/Student', storage);
    expect(sid1).toMatch(/^s/);
    expect(loadAiSessionId('/School/Student', storage)).toBe(sid1);
    expect(loadAiSessionId('/School/Class', storage)).not.toBe(sid1);
    expect(aiSessionKey('/School/Student')).toBe('cube-ai-session:/School/Student');

    const reset = resetAiSessionId('/School/Student', storage);
    expect(reset).not.toBe(sid1);
  });

  it('查询条件编码为 Base64', () => {
    expect(encodeAiQuery({})).toBe('');
    const encoded = encodeAiQuery({ Q: '张三', pageIndex: 1, empty: '' });
    expect(atob(encoded)).toBe('Q=%E5%BC%A0%E4%B8%89&pageIndex=1');
  });

  it('逐块解析 SSE，处理跨块缓冲', () => {
    const first = parseSseChunk('', 'data: {"type":"content_delta","content":"你"}\n\ndata: {"type":"tool_call_st');
    expect(first.events).toHaveLength(1);
    expect(first.events[0].content).toBe('你');

    const second = parseSseChunk(first.buffer, 'art","name":"fill_form","toolCallId":"c1"}\n\n');
    expect(second.events).toHaveLength(1);
    expect(second.events[0].type).toBe('tool_call_start');
    expect(second.events[0].name).toBe('fill_form');
    expect(second.buffer).toBe('');
  });

  it('忽略非法 JSON 行', () => {
    const parsed = parseSseChunk('', 'data: not-json\n\ndata: {"type":"error","message":"x"}\n\n');
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0].type).toBe('error');
  });

  it('序列化 run_js 结果', () => {
    expect(serializeAiResult(undefined)).toBe('undefined');
    expect(serializeAiResult(null)).toBe('null');
    expect(serializeAiResult({ a: 1 })).toBe('{"a":1}');
    expect(serializeAiResult(() => 1)).toBe('[Function]');
  });
});
