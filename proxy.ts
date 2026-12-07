import { NextRequest, NextResponse } from "next/server";
import { PILOT_COOKIE, verifyPilotSessionToken } from "@/src/server/pilot-auth";
import { isMaintenanceMode, isPilotMode } from "@/src/server/runtime-config";
import { getWidgetDecisionSession } from "@/src/server/xhs-access";

const PUBLIC_PATHS = ["/access", "/privacy", "/terms", "/support", "/maintenance", "/api/health", "/api/pilot/access", "/api/pilot/logout"];
function isPublic(pathname: string) { return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`)); }

export function proxy(request: NextRequest) {
  if (!isPilotMode()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (isMaintenanceMode() && !["/maintenance", "/privacy", "/terms", "/support", "/api/health"].some((item) => path === item || path.startsWith(`${item}/`))) {
    return NextResponse.redirect(new URL("/maintenance", request.url));
  }
  if (isPublic(path) || path === "/api/widget/session") return NextResponse.next();
  const session = verifyPilotSessionToken(request.cookies.get(PILOT_COOKIE)?.value);
  if (session) return NextResponse.next();
  if (getWidgetDecisionSession(request)) return NextResponse.next();
  if (path.startsWith("/api/")) return NextResponse.json({ error: "需要有效的试运行邀请码" }, { status: 401 });
  const access = new URL("/access", request.url);
  access.searchParams.set("next", `${path}${request.nextUrl.search}`);
  return NextResponse.redirect(access);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)"] };
