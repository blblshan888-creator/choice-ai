import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { takeRateLimit } from "@/src/server/rate-limit";
import { anonymizeSession, structuredLog } from "@/src/server/telemetry";

const eventSchema = z.object({
  eventId: z.string().min(1).max(100), deviceId: z.string().uuid(),
  name: z.enum(["decision_started", "strategy_detected", "recommendation_shown", "recommendation_rejected", "decision_completed", "arrangement_completed", "fallback_used", "error_shown"]),
  createdAt: z.string().datetime(), sessionId: z.string().max(100).optional(), durationMs: z.number().int().nonnegative().max(600000).optional(), outcome: z.enum(["accepted", "rejected", "ended"]).optional(), degradation: z.enum(["ai", "amap", "location", "generic"]).optional(), errorCode: z.string().max(60).optional(),
}).strict();
const batchSchema = z.object({ events: z.array(eventSchema).min(1).max(25) }).strict();

export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response || !auth.session) return auth.response!;
  if (!takeRateLimit(`telemetry:${auth.session.inviteId}`, 300, 60 * 60 * 1000)) return NextResponse.json({ error: "事件频率过高" }, { status: 429 });
  try {
    const batch = batchSchema.parse(await request.json());
    batch.events.forEach(({ sessionId, ...event }) => structuredLog("choice_telemetry", { inviteId: auth.session!.inviteId, ...event, sessionKey: sessionId ? anonymizeSession(sessionId) : null }));
    return NextResponse.json({ accepted: batch.events.length });
  } catch { return NextResponse.json({ error: "事件数据不符合最小字段规范" }, { status: 400 }); }
}
