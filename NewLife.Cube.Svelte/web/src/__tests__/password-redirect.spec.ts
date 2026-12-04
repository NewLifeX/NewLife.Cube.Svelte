import { describe, expect, it } from 'vitest';
import { validatePassword, validatePasswordConfirm } from '#lib/utils/password.ts';
import { isAuthPath, resolveLoginRedirect, buildLoginLocation } from '#lib/utils/redirect.ts';

describe('密码规则', () => {
  it('按站点复杂度正则校验', () => {
    const security = { passwordComplexity: true, passwordStrength: '^.{8,}$' };
    expect(validatePassword('', security)).toBe('请输入密码');
    expect(validatePassword('abc', security)).toContain('密码不符合要求');
    expect(validatePassword('abcdefgh', security)).toBeNull();
  });

  it('无复杂度要求时只校验最小长度', () => {
    expect(validatePassword('abc')).toContain('不少于');
    expect(validatePassword('abcdef')).toBeNull();
  });

  it('两次密码一致', () => {
    expect(validatePasswordConfirm('a', '')).toBe('请输入确认密码');
    expect(validatePasswordConfirm('a', 'b')).toBe('两次密码输入不一致');
    expect(validatePasswordConfirm('a', 'a')).toBeNull();
  });
});

describe('登录跳转', () => {
  it('认证页面与站外地址回退首页', () => {
    expect(isAuthPath('/login')).toBe(true);
    expect(isAuthPath('/register?oauthToken=x')).toBe(true);
    expect(isAuthPath('/School/Student')).toBe(false);
    expect(resolveLoginRedirect('/School/Student')).toBe('/School/Student');
    expect(resolveLoginRedirect('https://evil.com')).toBe('/');
    expect(resolveLoginRedirect('//evil.com')).toBe('/');
    expect(resolveLoginRedirect('/login')).toBe('/');
    expect(resolveLoginRedirect(undefined)).toBe('/');
  });

  it('构造登录地址携带回跳', () => {
    expect(buildLoginLocation('/School/Student')).toEqual({ path: '/login', redirect: '/School/Student' });
    expect(buildLoginLocation('/login')).toEqual({ path: '/login' });
  });
});
