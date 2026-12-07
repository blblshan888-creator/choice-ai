import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { takeRateLimit } from "@/src/server/rate-limit";
import { anonymizeSession, structuredLog } from "@/src/server/telemetry";

const feedbackSchema = z.object({ sessionId: z.string().min(1).max(100), rating: z.enum(["satisfied", "neutral", "dissatisfied"]), categories: z.array(z.enum(["place", "distance", "budget", "reason", "interaction", "error", "other"])).max(5), comment: z.string().max(500).optional(), createdAt: z.string().datetime() }).strict();
export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response || !auth.session) return auth.response!;
  if (!takeRateLimit(`feedback:${auth.session.inviteId}`, 30, 24 * 60 * 60 * 1000)) return NextResponse.json({ error: "今天提交的反馈已达到上限" }, { status: 429 });
  try {
    const feedback = feedbackSchema.parse(await request.json());
    structuredLog("choice_feedback", { inviteId: auth.session.inviteId, sessionKey: anonymizeSession(feedback.sessionId), rating: feedback.rating, categories: feedback.categories, comment: feedback.comment?.replace(/[\u0000-\u001f\u007f]/g, " ").trim() || null, createdAt: feedback.createdAt });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "反馈格式不正确" }, { status: 400 }); }
}
