import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { createXhsPlatformClient } from '@/src/server/xhs-platform';
import { signXhsSession, verifyXhsSession, XHS_SESSION_SECONDS } from '@/src/server/xhs-session';

const appId = 'xhs-test-app-id';
const appSecret = 'fake-app-secret-for-tests-only';
const config = { appId, secret: 'fake-session-secret-at-least-32-characters', policyVersion: 'test-policy' };
const tokenValue = 'fake-platform-access-token';
const reply = (data: unknown) => new Response(JSON.stringify({ success: true, code: 0, data }));
const tokenReply = () => reply({ access_token: tokenValue, expire_in: 7200 });
const sessionReply = () => reply({ openid: 'fake-user-openid', session_key: 'discard-this-session-key' });
afterEach(() => vi.useRealTimers());

describe('小组件平台登录交换', () => {
  it('只访问官方接口，凭证留在服务端，返回最小身份', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tokenReply()).mockResolvedValueOnce(sessionReply());
    const client = createXhsPlatformClient({ appId, appSecret, fetcher });
    expect(await client.exchangeCode('test-code')).toEqual({ openId: 'fake-user-openid' });
    const [tokenUrl, tokenOptions] = fetcher.mock.calls[0];
    expect(String(tokenUrl)).toBe('https://miniapp.xiaohongshu.com/api/rmp/token');
    expect(JSON.parse(String(tokenOptions?.body))).toEqual({ appid: appId, secret: appSecret });
    expect(tokenOptions).toMatchObject({ redirect: 'error', cache: 'no-store' });
    const sessionUrl = new URL(String(fetcher.mock.calls[1][0]));
    expect(sessionUrl.pathname).toBe('/api/rmp/session');
    expect(sessionUrl.searchParams.get('code')).toBe('test-code');
    expect(sessionUrl.searchParams.get('app_id')).toBe(appId);
    expect(sessionUrl.searchParams.get('access_token')).toBe(tokenValue);
  });
  it('缓存应用凭证，并合并同进程并发刷新', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url => String(url).includes('/token') ? tokenReply() : sessionReply());
    const client = createXhsPlatformClient({ appId, appSecret, fetcher });
    await Promise.all([client.exchangeCode('code-one'), client.exchangeCode('code-two')]);
    await client.exchangeCode('code-three');
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes('/token'))).toHaveLength(1);
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes('/session'))).toHaveLength(3);
  });
  it('临近到期才刷新，刷新失败不使用过期凭证', async () => {
    let now = 0;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url => String(url).includes('/token') ? tokenReply() : sessionReply());
    const client = createXhsPlatformClient({ appId, appSecret, fetcher, now: () => now });
    await client.exchangeCode('first');
    now = 7140 * 1000;
    fetcher.mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
    await expect(client.exchangeCode('second')).rejects.toMatchObject({ category: 'upstream' });
    await client.exchangeCode('third');
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes('/token'))).toHaveLength(3);
  });
  it.each(['', 'a b', 'https://example.com', 'x'.repeat(513)])('非法登录code不触发请求：%s', async code => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(createXhsPlatformClient({ appId, appSecret, fetcher }).exchangeCode(code)).rejects.toMatchObject({ category: 'invalid_code' });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('拒绝缺少密钥的配置', () => {
    expect(() => createXhsPlatformClient({ appId, appSecret: '' })).toThrow('configuration');
  });
  it('错误不会回显原始URL、code、token或密钥', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error(`request failed: ${appSecret} ${tokenValue} private-code`));
    await expect(createXhsPlatformClient({ appId, appSecret, fetcher }).exchangeCode('private-code')).rejects.toMatchObject({ message: '小红书身份校验失败：upstream' });
  });
  it.each([
    { success: false, code: 0, data: {} },
    { success: true, code: 1, data: {} },
    { success: true, code: 0, data: { access_token: 'short', expire_in: 7200 } },
    { success: true, code: 0, data: { access_token: tokenValue, expire_in: 0 } }
  ])('拒绝无效平台返回结构', async body => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body)));
    await expect(createXhsPlatformClient({ appId, appSecret, fetcher }).exchangeCode('code')).rejects.toMatchObject({ category: 'invalid_response' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('不因session缺失而生成假身份，也不重试一次性code', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(tokenReply()).mockResolvedValueOnce(reply({ openid: 'user' }));
    await expect(createXhsPlatformClient({ appId, appSecret, fetcher }).exchangeCode('code')).rejects.toMatchObject({ category: 'invalid_response' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('超时取消请求且不泄露供应商错误', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('secret-bearing URL')), { once: true });
    }));
    const pending = createXhsPlatformClient({ appId, appSecret, fetcher }).exchangeCode('code');
    const assertion = expect(pending).rejects.toMatchObject({ category: 'timeout' });
    await vi.advanceTimersByTimeAsync(6000); await assertion;
  });
});

describe('独立用途小组件会话', () => {
  const now = 1_800_000_000_000;
  it('30分钟有效，负载无openid和平台会话密钥', () => {
    const token = signXhsSession('private-user', config, now);
    const session = verifyXhsSession(token, config, now + 1000);
    expect(session).toMatchObject({ aud: 'choice:xhs-widget:v1', appId, policy: 'test-policy', expiresAt: now + XHS_SESSION_SECONDS * 1000 });
    const payload = Buffer.from(token.split('.')[0], 'base64url').toString();
    expect(payload).not.toContain('private-user');
    expect(payload).not.toContain('openid'); expect(payload).not.toContain('session_key');
    expect(verifyXhsSession(token, config, now + XHS_SESSION_SECONDS * 1000)).toBeNull();
  });
  it('不同应用、政策版本、密钥或篡改均拒绝', () => {
    const token = signXhsSession('user', config, now);
    expect(verifyXhsSession(token, { ...config, appId: 'other-app-id' }, now)).toBeNull();
    expect(verifyXhsSession(token, { ...config, policyVersion: 'new-policy' }, now)).toBeNull();
    expect(verifyXhsSession(token, { ...config, secret: 'different-secret-at-least-32-characters' }, now)).toBeNull();
    expect(verifyXhsSession(token + '.extra', config, now)).toBeNull();
    expect(verifyXhsSession(token + 'tamper', config, now)).toBeNull();
  });
  it('即便签名合法，其他用途和额外字段也拒绝', () => {
    const token = signXhsSession('user', config, now);
    const data = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());
    for (const body of [{ ...data, aud: 'admin' }, { ...data, inviteId: 'tester-1' }, { ...data, expiresAt: now + 86400000 }]) {
      const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
      const sig = createHmac('sha256', config.secret).update(`xhs-session:${payload}`).digest('base64url');
      expect(verifyXhsSession(`${payload}.${sig}`, config, now)).toBeNull();
    }
  });
  it('缺失配置不使用开发默认密钥', () => {
    expect(() => signXhsSession('user', { ...config, secret: '' }, now)).toThrow();
    expect(verifyXhsSession('anything', { ...config, secret: '' }, now)).toBeNull();
  });
  it('拒绝未来签发和非有限时间', () => {
    expect(verifyXhsSession(signXhsSession('user', config, now + 61000), config, now)).toBeNull();
    expect(verifyXhsSession(signXhsSession('user', config, now), config, NaN)).toBeNull();
  });
});
