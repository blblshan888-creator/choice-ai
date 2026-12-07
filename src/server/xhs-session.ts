import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const XHS_SESSION_SECONDS = 30 * 60;
const audience = 'choice:xhs-widget:v1';
const payloadSchema = z.object({
  aud: z.literal(audience), appId: z.string().min(8).max(128),
  subject: z.string().regex(/^[a-f0-9]{64}$/), policy: z.string().min(1).max(64),
  issuedAt: z.number().int().nonnegative(), expiresAt: z.number().int().nonnegative()
}).strict();
export type XhsSession = z.infer<typeof payloadSchema>;
export interface XhsSessionConfig { appId: string; secret: string; policyVersion: string }

function validConfig(config: XhsSessionConfig) {
  return /^[A-Za-z0-9_-]{8,128}$/.test(config.appId) && config.secret.length >= 32 &&
    config.policyVersion.length > 0 && config.policyVersion.length <= 64;
}
function mac(secret: string, value: string) { return createHmac('sha256', secret).update(value).digest(); }

export function signXhsSession(openId: string, config: XhsSessionConfig, now = Date.now()): string {
  if (!validConfig(config) || !openId || openId.length > 256 || !Number.isSafeInteger(now) || now < 0) {
    throw new Error('小组件会话配置或身份无效');
  }
  const payload: XhsSession = {
    aud: audience, appId: config.appId,
    subject: mac(config.secret, `xhs-subject:${config.appId}:${openId}`).toString('hex'),
    policy: config.policyVersion, issuedAt: now, expiresAt: now + XHS_SESSION_SECONDS * 1000
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encoded}.${mac(config.secret, `xhs-session:${encoded}`).toString('base64url')}`;
}

export function verifyXhsSession(token: string | undefined, config: XhsSessionConfig, now = Date.now()): XhsSession | null {
  if (!validConfig(config) || !token || token.length > 2048 || !Number.isSafeInteger(now) || now < 0) return null;
  const segments = token.split('.');
  if (segments.length !== 2 || !segments.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return null;
  const [payload, signature] = segments;
  try {
    const supplied = Buffer.from(signature, 'base64url');
    const expected = mac(config.secret, `xhs-session:${payload}`);
    if (supplied.toString('base64url') !== signature || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    const bytes = Buffer.from(payload, 'base64url');
    if (bytes.toString('base64url') !== payload) return null;
    const parsed = payloadSchema.safeParse(JSON.parse(bytes.toString('utf8')));
    if (!parsed.success) return null;
    const session = parsed.data;
    if (session.appId !== config.appId || session.policy !== config.policyVersion ||
        session.expiresAt <= now || session.issuedAt > now + 60_000 ||
        session.expiresAt - session.issuedAt !== XHS_SESSION_SECONDS * 1000) return null;
    return session;
  } catch { return null; }
}
