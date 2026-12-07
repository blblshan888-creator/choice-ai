import { NextResponse } from 'next/server';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { isMaintenanceMode } from '@/src/server/runtime-config';
import { takeRateLimit } from '@/src/server/rate-limit';
import { xhsAccessConfig, xhsPlatformClient } from '@/src/server/xhs-access';
import { signXhsSession, XHS_SESSION_SECONDS } from '@/src/server/xhs-session';

export const runtime = 'nodejs';
const MAX_BODY_BYTES = 2048;
const bodySchema = z.object({ code: z.string().trim().min(1).max(512).regex(/^[A-Za-z0-9_.~-]+$/),
  accepted: z.literal(true), policyVersion: z.string().min(1).max(64) }).strict();
const headers = { 'cache-control': 'no-store', pragma: 'no-cache' };
const respond = (body: Record<string, unknown>, status: number) => NextResponse.json(body, { status, headers });

async function readBody(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !request.body) throw new Error('body');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new Error('body'); }
      chunks.push(chunk.value);
    }
    return bodySchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } finally { reader.releaseLock(); }
}

export async function POST(request: Request) {
  const config = xhsAccessConfig();
  if (!config || isMaintenanceMode()) return respond({ error: '小组件访问暂未启用。' }, 503);
  // Caddy must overwrite forwarding headers; global bound still applies if an
  // upstream is misconfigured. Neither IP nor code is logged or returned.
  const ip = request.headers.get('x-real-ip') || 'unknown';
  const ipKey = createHmac('sha256', config.secret).update(`xhs-login:${ip.slice(0, 128)}`).digest('hex');
  if (!takeRateLimit('xhs-login:global', 300, 60 * 60 * 1000) ||
      !takeRateLimit(`xhs-login:${ipKey}`, 5, 15 * 60 * 1000)) {
    return respond({ error: '登录请求过于频繁，请稍后再试。' }, 429);
  }
  let body: z.infer<typeof bodySchema>;
  try { body = await readBody(request); }
  catch { return respond({ error: '请同意隐私说明并提交有效登录凭证。' }, 400); }
  if (body.policyVersion !== config.policyVersion) return respond({ error: '隐私说明已更新，请重新阅读并确认。' }, 400);
  try {
    const identity = await xhsPlatformClient(config).exchangeCode(body.code);
    return respond({ token: signXhsSession(identity.openId, config), expiresIn: XHS_SESSION_SECONDS,
      policyVersion: config.policyVersion }, 200);
  } catch {
    return respond({ error: '小红书身份校验暂不可用，请重新进入后重试。' }, 502);
  }
}
