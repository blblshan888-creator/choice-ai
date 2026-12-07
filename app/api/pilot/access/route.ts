import { NextResponse } from "next/server";
import { matchInviteCode, PILOT_COOKIE, PILOT_SESSION_SECONDS, signPilotSession } from "@/src/server/pilot-auth";
import { isPilotMode } from "@/src/server/runtime-config";

const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function limited(ip: string, now = Date.now()) {
  const current = attempts.get(ip);
  if (!current || current.resetAt <= now) { attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS }); return false; }
  current.count += 1;
  return current.count > MAX_ATTEMPTS;
}

export async function POST(request: Request) {
  if (!isPilotMode()) return NextResponse.json({ ok: true, localDevelopment: true });
  const ip = clientIp(request);
  if (limited(ip)) return NextResponse.json({ error: "尝试次数过多，请 15 分钟后再试。" }, { status: 429 });
  try {
    const body = await request.json() as { code?: string; accepted?: boolean };
    if (!body.accepted) return NextResponse.json({ error: "请先阅读并同意试运行条款与隐私政策。" }, { status: 400 });
    const inviteId = body.code && body.code.length <= 128 ? matchInviteCode(body.code) : null;
    if (!inviteId) return NextResponse.json({ error: "邀请码无效或已被撤销。" }, { status: 401 });
    attempts.delete(ip);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(PILOT_COOKIE, signPilotSession(inviteId), {
      httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: PILOT_SESSION_SECONDS,
    });
    return response;
  } catch { return NextResponse.json({ error: "邀请码请求格式不正确。" }, { status: 400 }); }
}
