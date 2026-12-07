import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { explainWithAi } from "@/src/server/decision-ai";
import { takeRateLimit } from "@/src/server/rate-limit";

const requestSchema = z.object({
  plan: z.object({ name: z.string().max(80), description: z.string().max(500), durationMin: z.number(), durationMax: z.number(), budgetMin: z.number(), budgetMax: z.number(), intensity: z.enum(["low", "medium", "high"]), indoorOutdoor: z.enum(["indoor", "outdoor", "mixed"]), components: z.array(z.string().max(50)).max(10) }),
  input: z.object({ timePreset: z.enum(["one-hour", "two-three-hours", "weekend-half-day", "custom"]), mood: z.enum(["tired", "relax", "treat", "novel", "active", "decide"]), companion: z.enum(["solo", "partner", "friends", "colleagues", "family"]), budgetMax: z.number().optional(), indoorOutdoor: z.enum(["indoor", "outdoor", "mixed", "any"]), desiredActivity: z.string().max(100), parsed: z.object({ desiredTags: z.array(z.string()), excludedTags: z.array(z.string()), labels: z.array(z.string()), budgetMax: z.number().optional(), region: z.string().optional(), indoorOutdoor: z.enum(["indoor", "outdoor"]).optional(), maxTravelMinutes: z.number().optional() }).passthrough() }),
  groundedReasons: z.array(z.string().max(100)).max(3),
});
export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response || !auth.session) return auth.response!;
  if (!takeRateLimit(`ai:${auth.session.inviteId}`, 30, 60 * 60 * 1000)) return NextResponse.json({ error: "本小时 AI 使用次数已达到试运行上限，请稍后再试。" }, { status: 429 });
  try { return NextResponse.json(await explainWithAi(requestSchema.parse(await request.json())), { headers: { "cache-control": "no-store" } }); }
  catch { return NextResponse.json({ error: "推荐理由请求格式不正确" }, { status: 400 }); }
}
