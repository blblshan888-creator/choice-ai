import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDecisionAccess } from "@/src/server/route-auth";
import { parseDecisionWithAi } from "@/src/server/decision-ai";
import { takeRateLimit } from "@/src/server/rate-limit";

const bodySchema = z.object({ text: z.string().max(500) });
export async function POST(request: Request) {
  const auth = requireDecisionAccess(request); if (auth.response || !auth.session) return auth.response!;
  if (!takeRateLimit(`ai:${auth.session.inviteId}`, 30, 60 * 60 * 1000)) return NextResponse.json({ error: "本小时 AI 使用次数已达到试运行上限，请稍后再试。" }, { status: 429 });
  try { return NextResponse.json(await parseDecisionWithAi(bodySchema.parse(await request.json()).text), { headers: { "cache-control": "no-store" } }); }
  catch { return NextResponse.json({ error: "决策文本格式不正确" }, { status: 400 }); }
}
