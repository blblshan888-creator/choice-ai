import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { requireDecisionAccess, requirePilotAccess } from '@/src/server/route-auth';
import { getWidgetDecisionSession, isWidgetBusinessPath, xhsAccessConfig } from '@/src/server/xhs-access';
import { signXhsSession, verifyXhsSession } from '@/src/server/xhs-session';
import { inviteCodeDigest, PILOT_COOKIE, signPilotSession } from '@/src/server/pilot-auth';
import { POST as login } from '@/app/api/widget/session/route';
import { POST as search } from '@/app/api/places/search/route';

const { exchangeCode, limiter } = vi.hoisted(() => ({ exchangeCode: vi.fn(), limiter: vi.fn() }));
vi.mock('@/src/server/xhs-platform', () => ({ createXhsPlatformClient: () => ({ exchangeCode }) }));
vi.mock('@/src/server/rate-limit', () => ({ takeRateLimit: limiter }));

const previous = { ...process.env };
const origin = 'https://beta.example.com';
const config = { appId: 'xhs-test-app-id', secret: 'test-xhs-session-secret-at-least-32-characters', policyVersion: 'xhs-policy-v1' };
function request(path = '/api/places/search', method = 'POST', token?: string) {
  return new NextRequest(origin + path, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
}
function loginRequest(body: unknown, contentType = 'application/json') {
  return new Request(origin + '/api/widget/session', { method: 'POST', headers: { 'content-type': contentType, 'x-real-ip': 'test-ip' }, body: JSON.stringify(body) });
}
const validBody = { code: 'fake-once-code', accepted: true, policyVersion: 'xhs-policy-v1' };

beforeEach(() => {
  process.env.APP_ENV = 'pilot'; process.env.PILOT_MAINTENANCE_MODE = 'false';
  process.env.PILOT_SESSION_SECRET = 'separate-pilot-secret-at-least-32-characters';
  process.env.PILOT_POLICY_VERSION = 'pilot-v1';
  process.env.PILOT_INVITE_CODES = `tester-1:${inviteCodeDigest('fake-invite')}`;
  process.env.XHS_WIDGET_DEPLOYMENT = 'single-process';
  process.env.XHS_APP_ID = config.appId; process.env.XHS_APP_SECRET = 'test-platform-secret-never-real';
  process.env.XHS_SESSION_SECRET = config.secret; process.env.XHS_POLICY_VERSION = config.policyVersion;
  delete process.env.VERCEL;
  exchangeCode.mockReset().mockResolvedValue({ openId: 'private-openid' });
  limiter.mockReset().mockReturnValue(true);
});
afterEach(() => { process.env = { ...previous }; });

describe('小组件访问范围与原版隔离', () => {
  it('默认关闭、凭证缺失或serverless均不能启用', () => {
    delete process.env.XHS_WIDGET_DEPLOYMENT;
    expect(xhsAccessConfig()).toBeNull();
    process.env.XHS_WIDGET_DEPLOYMENT = 'single-process'; process.env.VERCEL = '1';
    expect(xhsAccessConfig()).toBeNull();
    delete process.env.VERCEL; delete process.env.XHS_APP_SECRET;
    expect(xhsAccessConfig()).toBeNull();
  });
  it('禁止和网页共用签名密钥', () => {
    process.env.XHS_SESSION_SECRET = process.env.PILOT_SESSION_SECRET;
    expect(xhsAccessConfig()).toBeNull();
  });
  it('仅决策API可使用Bearer，原版邀请码验证不接受它', () => {
    const token = signXhsSession('user', config);
    const req = request('/api/places/search', 'POST', token);
    expect(getWidgetDecisionSession(req)?.inviteId).toMatch(/^xhs:[a-f0-9]{64}$/);
    expect(requireDecisionAccess(req).response).toBeNull();
    expect(requirePilotAccess(req).response?.status).toBe(401);
    expect(proxy(req).headers.get('x-middleware-next')).toBe('1');
  });
  it.each(['/choose', '/me', '/admin', '/api/pilot/access', '/api/pilot/logout', '/api/widget/session', '/api/places/search/extra'])('不授予非业务路径权限 %s', path => {
    expect(getWidgetDecisionSession(request(path, 'POST', signXhsSession('user', config)))).toBeNull();
  });
  it('原网页仍跳转邀请码页，后台同样不能用Bearer访问', () => {
    const token = signXhsSession('user', config);
    for (const path of ['/choose', '/admin']) {
      const response = proxy(request(path, 'GET', token));
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toContain('/access?');
    }
  });
  it('仅支持明确HTTP方法，不用子路径扩展范围', () => {
    expect(isWidgetBusinessPath('/api/maps/static', 'GET')).toBe(true);
    expect(isWidgetBusinessPath('/api/places/amap/B123', 'GET')).toBe(true);
    expect(isWidgetBusinessPath('/api/places/search', 'DELETE')).toBe(false);
    expect(isWidgetBusinessPath('/api/maps/static/extra', 'GET')).toBe(false);
  });
  it('网页邀请码Cookie仍按原逻辑通过', () => {
    const req = new NextRequest(origin + '/choose', { headers: { cookie: `${PILOT_COOKIE}=${signPilotSession('tester-1')}` } });
    expect(proxy(req).headers.get('x-middleware-next')).toBe('1');
    expect(requirePilotAccess(req).response).toBeNull();
  });
  it('拒绝小组件token伪装原版Cookie', () => {
    const req = new NextRequest(origin + '/choose', { headers: { cookie: `${PILOT_COOKIE}=${signXhsSession('user', config)}` } });
    expect(proxy(req).status).toBe(307);
  });
  it('失效会话在代理和API二次检查均被拒绝', async () => {
    const req = request('/api/places/search', 'POST', signXhsSession('user', config, Date.now() - 31 * 60 * 1000));
    expect(proxy(req).status).toBe(401);
    expect((await search(req)).status).toBe(401);
  });
  it('合法小组件身份进入业务API后仍执行参数检查', async () => {
    const req = new Request(origin + '/api/places/search', { method: 'POST',
      headers: { authorization: `Bearer ${signXhsSession('user', config)}`, 'content-type': 'application/json' }, body: JSON.stringify({ city: '' }) });
    expect((await search(req)).status).toBe(400);
  });
  it('维护模式不允许小组件绕过', () => {
    process.env.PILOT_MAINTENANCE_MODE = 'true';
    const req = request('/api/places/search', 'POST', signXhsSession('user', config));
    expect(getWidgetDecisionSession(req)).toBeNull();
    expect(proxy(req).headers.get('location')).toContain('/maintenance');
  });
});

describe('平台身份交换入口', () => {
  it('校验同意和政策版本后才交换，结果不下发Cookie或原始身份', async () => {
    const response = await login(loginRequest(validBody));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.expiresIn).toBe(1800);
    expect(verifyXhsSession(body.token, config)?.subject).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(body)).not.toContain('private-openid');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(exchangeCode).toHaveBeenCalledWith('fake-once-code');
  });
  it.each([{ ...validBody, accepted: false }, { ...validBody, policyVersion: 'old' },
    { ...validBody, code: 'invalid code' }, { ...validBody, rawOpenId: 'forged' }])('拒绝未同意、旧政策及异常结构', async body => {
    expect((await login(loginRequest(body))).status).toBe(400);
    expect(exchangeCode).not.toHaveBeenCalled();
  });
  it('拒绝超大请求和非JSON', async () => {
    expect((await login(loginRequest({ ...validBody, padding: 'x'.repeat(3000) }))).status).toBe(400);
    expect((await login(loginRequest(validBody, 'text/plain'))).status).toBe(400);
    expect(exchangeCode).not.toHaveBeenCalled();
  });
  it('默认关闭时直接拒绝，不请求平台', async () => {
    delete process.env.XHS_WIDGET_DEPLOYMENT;
    expect((await login(loginRequest(validBody))).status).toBe(503);
    expect(exchangeCode).not.toHaveBeenCalled();
  });
  it('频率受限时不触发平台请求', async () => {
    limiter.mockReturnValue(false);
    expect((await login(loginRequest(validBody))).status).toBe(429);
    expect(exchangeCode).not.toHaveBeenCalled();
  });
  it('平台失败只返回固定文案，不泄露原始错误', async () => {
    exchangeCode.mockRejectedValue(new Error('secret token code private-openid'));
    const response = await login(loginRequest(validBody));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toMatch(/secret|token|openid/);
  });
});
