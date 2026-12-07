import "server-only";
import { NextResponse } from "next/server";
import { getPilotSession } from "./pilot-auth";
import { getWidgetDecisionSession } from "./xhs-access";

export function requirePilotAccess(request: Request) {
  const session = getPilotSession(request);
  return session ? { session, response: null } : { session: null, response: NextResponse.json({ error: "需要有效的试运行邀请码" }, { status: 401 }) };
}

/** Only decision business APIs call this; page/admin access stays invite-only. */
export function requireDecisionAccess(request: Request) {
  const session = getWidgetDecisionSession(request) ?? getPilotSession(request);
  return session ? { session, response: null } : { session: null, response: NextResponse.json({ error: "需要有效的访问授权" }, { status: 401 }) };
}
