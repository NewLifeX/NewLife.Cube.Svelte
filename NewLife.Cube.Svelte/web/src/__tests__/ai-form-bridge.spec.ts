import { describe, expect, it, beforeEach } from 'vitest';
import { applyAiFillValues, clearAiFillTargets, registerAiFillTarget } from '#lib/utils/aiFormBridge.ts';

describe('AI 填表桥接', () => {
  beforeEach(() => {
    clearAiFillTargets();
  });

  it('没有表单时返回 false', () => {
    expect(applyAiFillValues({ Name: '张三' })).toBe(false);
  });

  it('后进先出，只填充最上层表单', () => {
    const calls: string[] = [];
    registerAiFillTarget((values) => {
      calls.push(`first:${Object.keys(values).join(',')}`);
    });
    const unregister = registerAiFillTarget((values) => {
      calls.push(`second:${Object.keys(values).join(',')}`);
    });

    expect(applyAiFillValues({ Name: '张三' })).toBe(true);
    expect(calls).toEqual(['second:Name']);

    unregister();
    expect(applyAiFillValues({ Age: 18 })).toBe(true);
    expect(calls).toEqual(['second:Name', 'first:Age']);
  });

  it('目标返回 false 表示无法接收', () => {
    registerAiFillTarget(() => false);
    expect(applyAiFillValues({ Name: '张三' })).toBe(false);
  });

  it('空值不触发', () => {
    let called = 0;
    registerAiFillTarget(() => {
      called++;
    });
    expect(applyAiFillValues(null)).toBe(false);
    expect(called).toBe(0);
  });
});
