import 'server-only';
import type { PilotSession } from '@/src/lib/types';
import { isMaintenanceMode } from './runtime-config';
import { createXhsPlatformClient } from './xhs-platform';
import { verifyXhsSession, type XhsSessionConfig } from './xhs-session';

export interface XhsAccessConfig extends XhsSessionConfig { appSecret: string }

/** Disabled unless an operator explicitly confirms single-process deployment. */
export function xhsAccessConfig(): XhsAccessConfig | null {
  if (process.env.XHS_WIDGET_DEPLOYMENT !== 'single-process' || process.env.VERCEL) return null;
  const appId = process.env.XHS_APP_ID ?? '', appSecret = process.env.XHS_APP_SECRET ?? '';
  const secret = process.env.XHS_SESSION_SECRET ?? '', policyVersion = process.env.XHS_POLICY_VERSION ?? '';
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(appId) || appSecret.trim().length < 16 ||
      secret.length < 32 || secret === process.env.PILOT_SESSION_SECRET ||
      !policyVersion || policyVersion.length > 64) return null;
  return { appId, appSecret, secret, policyVersion };
}

const POST_PATHS = new Set([
  '/api/places/search', '/api/routes/estimate', '/api/location/resolve',
  '/api/assistant/parse', '/api/assistant/explain', '/api/assistant/guide',
  '/api/feedback', '/api/telemetry'
]);
export function isWidgetBusinessPath(path: string, method: string) {
  return method === 'POST' ? POST_PATHS.has(path) : method === 'GET' &&
    (path === '/api/maps/static' || /^\/api\/places\/(?:amap|mock)\/[A-Za-z0-9_-]+$/.test(path));
}

export function getWidgetDecisionSession(request: Request): PilotSession | null {
  const config = xhsAccessConfig();
  if (!config || isMaintenanceMode() || !isWidgetBusinessPath(new URL(request.url).pathname, request.method)) return null;
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const session = verifyXhsSession(authorization.slice(7), config);
  if (!session) return null;
  // Compatibility context for existing per-actor rate limits. This is NOT an invite
  // token and is never accepted by verifyPilotSessionToken or issued as a cookie.
  return { inviteId: `xhs:${session.subject}`, issuedAt: session.issuedAt,
    expiresAt: session.expiresAt, policyVersion: session.policy };
}

let platform: { appId: string; appSecret: string; client: ReturnType<typeof createXhsPlatformClient> } | null = null;
export function xhsPlatformClient(config: XhsAccessConfig) {
  if (!platform || platform.appId !== config.appId || platform.appSecret !== config.appSecret) {
    platform = { appId: config.appId, appSecret: config.appSecret,
      client: createXhsPlatformClient({ appId: config.appId, appSecret: config.appSecret }) };
  }
  return platform.client;
}
