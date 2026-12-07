import { NextResponse } from "next/server";
import { z } from "zod";
import { guideWithAi } from "@/src/server/decision-ai";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { takeRateLimit } from "@/src/server/rate-limit";

const requestSchema = z.object({
  plan: z.object({ name: z.string().max(80), description: z.string().max(500), durationMin: z.number().int().positive(), durationMax: z.number().int().positive(), budgetMin: z.number().nonnegative(), budgetMax: z.number().nonnegative(), components: z.array(z.string().max(50)).max(10) }),
  context: z.object({ mood: z.enum(["tired", "relax", "treat", "novel", "active", "decide"]), companion: z.enum(["solo", "partner", "friends", "colleagues", "family"]), excludedTags: z.array(z.string().max(30)).max(8) }),
  previousTitle: z.string().max(40).optional(),
});

export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response || !auth.session) return auth.response!;
  if (!takeRateLimit(`guide:${auth.session.inviteId}`, 20, 60 * 60 * 1000)) return NextResponse.json({ error: "本小时具体指引更换次数已达到试运行上限，请稍后再试。" }, { status: 429 });
  try { return NextResponse.json(await guideWithAi(requestSchema.parse(await request.json())), { headers: { "cache-control": "no-store" } }); }
  catch { return NextResponse.json({ error: "具体指引请求格式不正确" }, { status: 400 }); }
}
