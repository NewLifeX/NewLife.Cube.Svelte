import { describe, expect, it } from 'vitest';
import {
  applyLanguage,
  dictionarySize,
  hasTranslation,
  isRtl,
  languageDirection,
  normalizeLanguage,
  translate,
} from '#lib/utils/i18n.ts';

describe('界面词表', () => {
  it('归一化语言代码', () => {
    expect(normalizeLanguage('')).toBe('zh-CN');
    expect(normalizeLanguage('zh-TW')).toBe('zh-CN');
    expect(normalizeLanguage('en')).toBe('en-US');
    expect(normalizeLanguage('en-GB')).toBe('en-US');
    expect(normalizeLanguage('ar')).toBe('ar-SA');
    expect(normalizeLanguage('fr-FR')).toBe('fr-FR');
  });

  it('按语言翻译并在未收录时回退原文', () => {
    expect(translate('新增', 'zh-CN')).toBe('新增');
    expect(translate('新增', 'en-US')).toBe('Add');
    expect(translate('新增', 'ar-SA')).toBe('إضافة');
    expect(translate('未收录的自定义文案', 'en-US')).toBe('未收录的自定义文案');
    expect(translate('', 'en-US')).toBe('');
  });

  it('按当前语言替换占位符', () => {
    expect(translate('{0} 分钟前', 'en-US', 30)).toBe('30 min ago');
    expect(translate('{0} 分钟前', 'zh-CN', 30)).toBe('30 分钟前');
    expect(translate('AI 已预填 {0} 个字段：{1}', 'en-US', 2, 'Name, Age')).toBe('AI filled 2 fields: Name, Age');
  });

  it('识别 RTL 语言并给出方向', () => {
    expect(isRtl('ar-SA')).toBe(true);
    expect(isRtl('he-IL')).toBe(true);
    expect(isRtl('fa')).toBe(true);
    expect(isRtl('en-US')).toBe(false);
    expect(languageDirection('ar')).toBe('rtl');
    expect(languageDirection('zh-CN')).toBe('ltr');
  });

  it('词表规模与命中判断', () => {
    expect(dictionarySize()).toBeGreaterThan(100);
    expect(hasTranslation('新增')).toBe(true);
    expect(hasTranslation('不存在的词条')).toBe(false);
  });

  it('无 DOM 环境下切换语言不抛异常', () => {
    expect(applyLanguage('en-US')).toBe('en-US');
    expect(applyLanguage('')).toBe('zh-CN');
  });
});
