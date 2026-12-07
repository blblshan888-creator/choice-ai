import 'server-only';
import { z } from 'zod';

const PLATFORM_ORIGIN = 'https://miniapp.xiaohongshu.com';
const TIMEOUT_MS = 6000;
const MAX_RESPONSE_CHARS = 32_768;
const envelope = z.object({ success: z.literal(true), code: z.literal(0), data: z.unknown() });
const tokenData = z.object({ access_token: z.string().min(16).max(4096), expire_in: z.number().int().min(120).max(86400) });
const sessionData = z.object({ openid: z.string().min(1).max(256), session_key: z.string().min(1).max(4096) });
const loginCode = z.string().trim().min(1).max(512).regex(/^[A-Za-z0-9_.~-]+$/);

export class XhsPlatformError extends Error {
  constructor(public readonly category: 'invalid_code' | 'configuration' | 'upstream' | 'invalid_response' | 'timeout') {
    super(`小红书身份校验失败：${category}`);
    this.name = 'XhsPlatformError';
  }
}

interface PlatformClientOptions {
  appId: string;
  appSecret: string;
  /** Single-process cache only. Do not instantiate independently across replicas. */
  fetcher?: typeof fetch;
  now?: () => number;
}

/** One instance per application process. All provider secrets stay inside this closure. */
export function createXhsPlatformClient(options: PlatformClientOptions) {
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(options.appId) || options.appSecret.trim().length < 16) {
    throw new XhsPlatformError('configuration');
  }
  const fetcher = options.fetcher ?? fetch, now = options.now ?? Date.now;
  let cached: { value: string; refreshAt: number } | null = null;
  let refreshing: Promise<string> | null = null;

  async function request(url: URL, init: RequestInit) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetcher(url, { ...init, cache: 'no-store', redirect: 'error', signal: controller.signal });
      if (!response.ok) throw new XhsPlatformError('upstream');
      const text = await response.text();
      if (text.length > MAX_RESPONSE_CHARS) throw new XhsPlatformError('invalid_response');
      let body: unknown;
      try { body = JSON.parse(text); } catch { throw new XhsPlatformError('invalid_response'); }
      const parsed = envelope.safeParse(body);
      if (!parsed.success) throw new XhsPlatformError('invalid_response');
      return parsed.data.data;
    } catch (error) {
      if (error instanceof XhsPlatformError) throw error;
      // Never propagate a fetch error: it may contain token/code query parameters.
      throw new XhsPlatformError(controller.signal.aborted ? 'timeout' : 'upstream');
    } finally { clearTimeout(timer); }
  }

  async function accessToken(): Promise<string> {
    if (cached && now() < cached.refreshAt) return cached.value;
    if (refreshing) return refreshing;
    const pending = (async () => {
      const data = await request(new URL('/api/rmp/token', PLATFORM_ORIGIN), {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ appid: options.appId, secret: options.appSecret })
      });
      const parsed = tokenData.safeParse(data);
      if (!parsed.success) throw new XhsPlatformError('invalid_response');
      cached = { value: parsed.data.access_token, refreshAt: now() + (parsed.data.expire_in - 60) * 1000 };
      return cached.value;
    })();
    refreshing = pending;
    try { return await pending; }
    finally { if (refreshing === pending) refreshing = null; }
  }

  return {
    async exchangeCode(code: string): Promise<{ openId: string }> {
      const parsedCode = loginCode.safeParse(code);
      if (!parsedCode.success) throw new XhsPlatformError('invalid_code');
      const token = await accessToken();
      const url = new URL('/api/rmp/session', PLATFORM_ORIGIN);
      url.searchParams.set('app_id', options.appId);
      url.searchParams.set('access_token', token);
      url.searchParams.set('code', parsedCode.data);
      const parsed = sessionData.safeParse(await request(url, { method: 'GET' }));
      if (!parsed.success) throw new XhsPlatformError('invalid_response');
      // session_key is validated, then discarded. Never return it to caller/client.
      return { openId: parsed.data.openid };
    }
  };
}
